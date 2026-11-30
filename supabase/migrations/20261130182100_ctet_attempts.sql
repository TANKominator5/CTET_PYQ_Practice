create schema if not exists ctet_private;
revoke all on schema ctet_private from public, anon, authenticated;
grant usage on schema ctet_private to authenticated;

-- The client never reads this table, including during a timed attempt.
create table ctet_private.paper_editions (
  paper_id text not null,
  revision text not null,
  exam_seconds integer check (exam_seconds = 9000),
  rules jsonb not null check (jsonb_typeof(rules) = 'object' and rules <> '{}'),
  primary key (paper_id, revision)
);
alter table ctet_private.paper_editions enable row level security;

create table public.ctet_attempts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  paper_id text not null,
  paper_revision text not null,
  mode text not null check (mode in ('exam', 'practice', 'revisit')),
  numbers integer[] not null check (cardinality(numbers) > 0),
  answers jsonb not null default '{}',
  flags integer[] not null default '{}',
  position integer not null,
  version integer not null default 0,
  started_at timestamptz not null default now(),
  deadline_at timestamptz,
  finished_at timestamptz,
  score integer,
  maximum integer,
  outcomes jsonb,
  foreign key (paper_id, paper_revision) references ctet_private.paper_editions(paper_id, revision),
  check ((mode = 'exam') = (deadline_at is not null))
);
alter table public.ctet_attempts enable row level security;
revoke all on public.ctet_attempts from public, anon, authenticated;
grant select on public.ctet_attempts to authenticated;
create policy "Learners read their own attempts" on public.ctet_attempts for select to authenticated
  using ((select auth.uid()) = user_id and (select auth.jwt() -> 'app_metadata' ->> 'provider') = 'google');
create index ctet_attempts_history on public.ctet_attempts (user_id, paper_id, finished_at, id);
create index ctet_attempts_editions on public.ctet_attempts (paper_id, paper_revision);
create unique index ctet_attempts_one_active on public.ctet_attempts (user_id, paper_id, mode)
  where finished_at is null;

create function ctet_private.google_user() returns uuid
language plpgsql stable set search_path = '' as $$
begin
  if auth.uid() is null or auth.jwt() -> 'app_metadata' ->> 'provider' is distinct from 'google' then
    raise exception using errcode = '42501', message = 'Google sign-in is required.';
  end if;
  return auth.uid();
end;
$$;

create function ctet_private.outcome(rule jsonb, answer jsonb)
returns text language sql immutable set search_path = '' as $$
  select case
    when rule->>'kind' = 'unscored' then 'unscored'
    when rule->>'kind' = 'bonus' then 'bonus'
    when answer is null then 'blank'
    when (rule->'options') @> jsonb_build_array(answer) then 'correct'
    else 'wrong'
  end;
$$;

create function ctet_private.finish(a public.ctet_attempts, completed_at timestamptz)
returns public.ctet_attempts language plpgsql set search_path = '' as $$
declare
  result jsonb;
begin
  select jsonb_object_agg(q.number, ctet_private.outcome(e.rules -> q.number::text, a.answers -> q.number::text))
    into strict result
  from ctet_private.paper_editions e
  cross join unnest(a.numbers) as q(number)
  where e.paper_id = a.paper_id and e.revision = a.paper_revision;

  update public.ctet_attempts as attempt
    set finished_at = completed_at, outcomes = result, version = attempt.version + 1,
        score = (select count(*) from jsonb_each_text(result) scored where scored.value in ('correct', 'bonus')),
        maximum = (select count(*) from jsonb_each_text(result) scored where scored.value <> 'unscored')
    where attempt.id = a.id returning attempt.* into strict a;
  return a;
end;
$$;

create function ctet_private.refresh(p_paper text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  learner uuid := ctet_private.google_user();
  a public.ctet_attempts;
begin
  for a in select * from public.ctet_attempts
    where user_id = learner and (p_paper is null or paper_id = p_paper)
      and finished_at is null and deadline_at <= clock_timestamp()
    order by id for update
  loop
    perform ctet_private.finish(a, a.deadline_at);
  end loop;
end;
$$;

create function ctet_private.start_attempt(p_paper text, p_revision text, p_mode text)
returns public.ctet_attempts language plpgsql security definer set search_path = '' as $$
declare
  learner uuid := ctet_private.google_user();
  a public.ctet_attempts;
  first_attempt public.ctet_attempts;
  edition ctet_private.paper_editions;
  selected integer[];
  opened_at timestamptz;
begin
  if p_mode is null or p_mode not in ('exam', 'practice', 'revisit') then
    raise exception using errcode = '22023', message = 'Choose a valid mode.';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(learner::text || ':' || p_paper, 0));
  perform ctet_private.refresh(p_paper);
  select * into a from public.ctet_attempts
    where user_id = learner and paper_id = p_paper and mode = p_mode and finished_at is null;
  if found then return a; end if;

  if p_mode = 'revisit' then
    select * into first_attempt from public.ctet_attempts
      where user_id = learner and paper_id = p_paper and mode in ('exam', 'practice') and finished_at is not null
      order by finished_at, id limit 1;
    if not found then
      raise exception using errcode = '22023', message = 'Complete an Exam or Practice attempt to unlock Revisit.';
    end if;
    p_revision := first_attempt.paper_revision;
    select array_agg(item.key::integer order by item.key::integer) into selected
      from jsonb_each_text(first_attempt.outcomes) item where item.value = 'wrong';
    if selected is null then
      raise exception using errcode = '22023', message = 'There are no incorrect answers to revisit.';
    end if;
  end if;

  select * into edition from ctet_private.paper_editions where paper_id = p_paper and revision = p_revision;
  if not found then
    raise exception using errcode = '22023', message = 'This paper edition is unavailable.';
  end if;
  if p_mode = 'exam' and edition.exam_seconds is null then
    raise exception using errcode = '22023', message = 'Exam is unavailable for this paper.';
  end if;
  if selected is null then
    select array_agg(question::integer order by question::integer) into selected
      from jsonb_object_keys(edition.rules) as items(question);
  end if;
  opened_at := clock_timestamp();
  insert into public.ctet_attempts (user_id, paper_id, paper_revision, mode, numbers, position, started_at, deadline_at)
    values (learner, p_paper, p_revision, p_mode, selected, selected[1], opened_at,
      case when p_mode = 'exam' then opened_at + make_interval(secs => edition.exam_seconds) end)
    returning * into a;
  return a;
end;
$$;

create function ctet_private.update_attempt(p_id uuid, p_version integer, p_action text, p_number integer, p_option integer, p_allow_blank boolean)
returns public.ctet_attempts language plpgsql security definer set search_path = '' as $$
declare
  learner uuid := ctet_private.google_user();
  a public.ctet_attempts;
  selected_rule jsonb;
  paper text;
  checked_at timestamptz;
begin
  select paper_id into paper from public.ctet_attempts where id = p_id and user_id = learner;
  if not found then
    raise exception using errcode = '22023', message = 'Attempt not found.';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(learner::text || ':' || paper, 0));
  select * into a from public.ctet_attempts where id = p_id and user_id = learner for update;
  if not found then
    raise exception using errcode = '22023', message = 'Attempt not found.';
  end if;
  checked_at := clock_timestamp();
  if a.finished_at is not null then return a; end if;
  if a.deadline_at <= checked_at then return ctet_private.finish(a, a.deadline_at); end if;
  if p_action = 'refresh' or a.version is distinct from p_version then return a; end if;
  if p_action = 'finish' then
    if a.mode <> 'exam' or (p_allow_blank is distinct from true and
      (select count(*) from jsonb_object_keys(a.answers)) < cardinality(a.numbers)) then
      raise exception using errcode = '22023', message = 'Confirm that you want to submit with unanswered questions.';
    end if;
    return ctet_private.finish(a, checked_at);
  end if;
  if p_number is null or not (p_number = any(a.numbers)) then
    raise exception using errcode = '22023', message = 'Question not found in this attempt.';
  end if;
  if p_action = 'answer' then
    if p_option is null or p_option not between 1 and 4 then
      raise exception using errcode = '22023', message = 'Choose a valid answer.';
    end if;
    if a.mode <> 'exam' and a.answers ? p_number::text then return a; end if;
    a.answers := a.answers || jsonb_build_object(p_number::text, p_option);
    if a.mode = 'revisit' then
      select rules -> p_number::text into selected_rule from ctet_private.paper_editions
        where paper_id = a.paper_id and revision = a.paper_revision;
      a.outcomes := coalesce(a.outcomes, '{}') ||
        jsonb_build_object(p_number::text, ctet_private.outcome(selected_rule, to_jsonb(p_option)));
    end if;
  elsif p_action = 'clear' and a.mode = 'exam' then
    a.answers := a.answers - p_number::text;
  elsif p_action = 'flag' and a.mode = 'exam' then
    a.flags := case when p_number = any(a.flags) then array_remove(a.flags, p_number) else array_append(a.flags, p_number) end;
  elsif p_action is distinct from 'position' then
    raise exception using errcode = '22023', message = 'This action is unavailable.';
  end if;

  update public.ctet_attempts
    set answers = a.answers, flags = a.flags, outcomes = a.outcomes, position = p_number, version = a.version + 1
    where id = a.id returning * into a;
  if a.mode <> 'exam' and (select count(*) from jsonb_object_keys(a.answers)) = cardinality(a.numbers) then
    return ctet_private.finish(a, checked_at);
  end if;
  return a;
end;
$$;

revoke execute on all functions in schema ctet_private from public, anon, authenticated;
grant execute on function ctet_private.refresh(text), ctet_private.start_attempt(text, text, text),
  ctet_private.update_attempt(uuid, integer, text, integer, integer, boolean) to authenticated;

create function public.ctet_refresh(p_paper text default null) returns void
language sql set search_path = '' as $$ select ctet_private.refresh(p_paper); $$;
create function public.ctet_start(p_paper text, p_revision text, p_mode text) returns public.ctet_attempts
language sql set search_path = '' as $$ select ctet_private.start_attempt(p_paper, p_revision, p_mode); $$;
create function public.ctet_update(p_id uuid, p_version integer, p_action text, p_number integer default null,
  p_option integer default null, p_allow_blank boolean default false) returns public.ctet_attempts
language sql set search_path = '' as $$ select ctet_private.update_attempt(p_id, p_version, p_action, p_number, p_option, p_allow_blank); $$;

revoke execute on function public.ctet_refresh(text), public.ctet_start(text, text, text),
  public.ctet_update(uuid, integer, text, integer, integer, boolean) from public, anon, authenticated;
grant execute on function public.ctet_refresh(text), public.ctet_start(text, text, text),
  public.ctet_update(uuid, integer, text, integer, integer, boolean) to authenticated;
