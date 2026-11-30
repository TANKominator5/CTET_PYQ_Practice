create index ctet_attempts_due on public.ctet_attempts (deadline_at, id)
  where finished_at is null and deadline_at is not null;

create function ctet_private.finish_due_exams()
returns void language plpgsql set search_path = '' as $$
declare
  attempt public.ctet_attempts;
begin
  for attempt in
    select * from public.ctet_attempts
    where finished_at is null and deadline_at <= statement_timestamp()
    order by deadline_at, id
    limit 250
    for update skip locked
  loop
    perform ctet_private.finish(attempt, attempt.deadline_at);
  end loop;
end;
$$;
revoke execute on function ctet_private.finish_due_exams() from public, anon, authenticated;

create extension if not exists pg_cron;
select cron.schedule('ctet-finalize-expired-exams', '* * * * *', 'select ctet_private.finish_due_exams()');
