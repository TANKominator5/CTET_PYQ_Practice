"use client";

import { ArrowLeft, ArrowRight, Check, Clock3, Flag, Languages, LayoutGrid } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import { editAttempt } from "@/app/attempt/actions";
import { outcomeFor, type Attempt, type AttemptEdit } from "@/lib/attempt";
import { modeNames, sectionNames, type Feedback, type Option, type QuestionView } from "@/lib/content-types";
import { FeedbackPanel } from "./feedback";
import { QuestionBody } from "./question-body";

function formatTimer(seconds: number) {
  return [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60]
    .map((value) => String(value).padStart(2, "0")).join(":");
}

/** What the server will make of an edit, applied locally so the screen updates at once. */
function applyEdit(attempt: Attempt, edit: AttemptEdit): Attempt {
  switch (edit.kind) {
    case "position":
      return { ...attempt, position: edit.number };
    case "answer":
      if (attempt.mode !== "exam" && attempt.answers[edit.number]) return attempt;
      return { ...attempt, position: edit.number, answers: { ...attempt.answers, [edit.number]: edit.option } };
    case "clear": {
      const answers = { ...attempt.answers };
      delete answers[edit.number];
      return { ...attempt, position: edit.number, answers };
    }
    case "flag":
      return {
        ...attempt, position: edit.number,
        flags: attempt.flags.includes(edit.number) ? attempt.flags.filter((n) => n !== edit.number) : [...attempt.flags, edit.number],
      };
    default:
      return attempt;
  }
}

function ExamTimer({ deadline, openedAt, offset, onExpiredChange }: {
  deadline: number; openedAt: number; offset: RefObject<number>; onExpiredChange: (expired: boolean) => void;
}) {
  const [now, setNow] = useState(openedAt);
  const callback = useRef(onExpiredChange);
  const remaining = Math.max(0, Math.ceil((deadline - now) / 1000));
  const expired = remaining === 0;

  useEffect(() => {
    callback.current = onExpiredChange;
  });
  useEffect(() => {
    const interval = window.setInterval(() => setNow(Date.now() + offset.current), 250);
    return () => window.clearInterval(interval);
  }, [offset]);
  useEffect(() => {
    callback.current(expired);
  }, [expired]);

  return (
    <div className={`timer ${remaining <= 300 ? "timer-low" : ""}`} role="timer" aria-label="Time remaining">
      <Clock3 size={19} /><span>{formatTimer(remaining)}</span>
    </div>
  );
}

export function Solver({ initial, questions, checked, openedAt, title }: {
  initial: Attempt; questions: QuestionView[]; checked: Record<number, Feedback>; openedAt: number; title: string;
}) {
  const router = useRouter();
  // `attempt` is what the learner sees: the server's last answer plus edits still being saved.
  const [attempt, setAttempt] = useState(initial);
  const [feedback, setFeedback] = useState(checked);
  const [revealed, setRevealed] = useState<number | null>(null);
  const [confirm, setConfirm] = useState(false);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [finishing, setFinishing] = useState(false);
  const [expired, setExpired] = useState(false);
  const confirmed = useRef(initial);
  const shown = useRef(initial);
  const queue = useRef<AttemptEdit[]>([]);
  const running = useRef(false);
  const offset = useRef(0);
  const feedbackRef = useRef<HTMLDivElement>(null);
  const exam = attempt.mode === "exam";
  const results = `/attempt/${attempt.id}/results`;
  const index = attempt.numbers.indexOf(attempt.position);
  const question = questions[index];
  const answer = attempt.answers[question.number];
  const explanation = feedback[question.number];
  const outcome = explanation ? outcomeFor(explanation.rule, answer) : null;
  const reveal = revealed === question.number;
  const answered = Object.keys(attempt.answers).length;

  const show = useCallback((next: Attempt) => {
    shown.current = next;
    setAttempt(next);
  }, []);

  // Saves run one at a time: each needs the version the previous one produced,
  // and the server ignores an edit made against an out-of-date version.
  const drain = useCallback(async () => {
    if (running.current) return;
    running.current = true;
    setSaving(true);
    const fail = (message: string) => {
      queue.current = [];
      // Fall back to what is actually saved, but stay on the question being viewed.
      show({ ...confirmed.current, position: shown.current.position });
      setFinishing(false);
      setError(message);
    };
    try {
      while (queue.current.length) {
        const edit = queue.current.shift()!;
        const before = confirmed.current;
        let result: Awaited<ReturnType<typeof editAttempt>>;
        try {
          result = await editAttempt(before.id, before.version, edit);
        } catch {
          fail("The connection was interrupted. Try saving again.");
          break;
        }
        if ("error" in result) {
          fail(result.error);
          break;
        }
        offset.current = result.serverTime - Date.now();
        const updated = result.attempt;
        confirmed.current = updated;
        if (result.feedback) {
          const { number, data } = result.feedback;
          setFeedback((current) => ({ ...current, [number]: data }));
          if (edit.kind === "answer" && edit.number === number && shown.current.position === number) {
            requestAnimationFrame(() => feedbackRef.current?.focus({ preventScroll: true }));
          }
        }
        if (updated.finished_at) {
          queue.current = [];
          show(updated);
          setConfirm(false);
          if (exam) router.replace(results);
          else setFinishing(false);
          break;
        }
        const didApply = edit.kind === "answer" ? updated.answers[edit.number] === edit.option
          : edit.kind === "position" ? updated.position === edit.number
          : edit.kind === "clear" ? !updated.answers[edit.number]
          : edit.kind === "flag" ? before.flags.includes(edit.number) !== updated.flags.includes(edit.number)
          : true;
        if (!didApply) {
          fail("This attempt changed in another tab or device. Check the saved answers and try again.");
          break;
        }
        if (edit.kind === "finish" || edit.kind === "refresh") {
          setConfirm(false);
          setFinishing(false);
        }
        show(queue.current.reduce(applyEdit, updated));
      }
    } finally {
      running.current = false;
      setSaving(false);
    }
  }, [exam, results, router, show]);

  const save = useCallback((edit: AttemptEdit) => {
    setError("");
    // Only the latest position matters, so rapid navigation becomes one save.
    if (edit.kind === "position") queue.current = queue.current.filter((item) => item.kind !== "position");
    queue.current.push(edit);
    show(applyEdit(shown.current, edit));
    if (edit.kind === "finish" || edit.kind === "refresh") setFinishing(true);
    void drain();
  }, [drain, show]);

  useEffect(() => {
    offset.current = openedAt - Date.now();
  }, [openedAt]);

  useEffect(() => {
    if (!saving) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [saving]);

  const onExpiredChange = (value: boolean) => {
    setExpired(value);
    if (value && !confirmed.current.finished_at) save({ kind: "refresh" });
  };

  function navigate(number: number) {
    setRevealed(null);
    save({ kind: "position", number });
  }

  const blocked = finishing || Boolean(attempt.finished_at) || expired;
  const selectLocked = blocked || (!exam && Boolean(answer));
  return (
    <main id="main" className="wrap page attempt-page">
      <header className="attempt-heading">
        <div>
          <Link className="back-link" href={`/papers/${attempt.paper_id}`}><ArrowLeft size={16} /> Paper details</Link>
          <h1>{title}</h1>
          <p>{modeNames[attempt.mode]} mode <span aria-hidden="true">·</span> {answered}/{attempt.numbers.length} answered
            {saving && <> <span aria-hidden="true">·</span> Saving…</>}</p>
        </div>
        {attempt.deadline_at && !attempt.finished_at && <ExamTimer deadline={Date.parse(attempt.deadline_at)} openedAt={openedAt}
          offset={offset} onExpiredChange={onExpiredChange} />}
      </header>
      <div className="solve-layout">
        <section className="panel solve-panel" aria-label="Current question">
          <div className="question-top">
            <span className="kicker">Question {question.number} <span aria-hidden="true">/</span> {sectionNames[question.section]}</span>
            {exam && <button className="quiet-button small" type="button" aria-pressed={attempt.flags.includes(question.number)} disabled={blocked}
              onClick={() => save({ kind: "flag", number: question.number })}><Flag size={16} /> Flag</button>}
            {!exam && question.translation && <button className="quiet-button small" type="button" aria-expanded={reveal}
              onClick={() => setRevealed(reveal ? null : question.number)}><Languages size={16} /> {reveal ? "Hide Bengali" : "Show Bengali"}</button>}
          </div>
          <QuestionBody question={question} translated={reveal} />
          <div className="solve-options" role="group" aria-label="Answer options">
            {question.text.options.map((text, i) => {
              const option = (i + 1) as Option;
              const accepted = explanation?.rule.kind === "choices" && explanation.rule.options.includes(option);
              const color = accepted ? "option-correct" : answer === option && outcome === "wrong" ? "option-wrong" : answer === option ? "option-picked" : "";
              return (
                <button key={option} type="button" className={`option ${color}`} disabled={selectLocked} aria-pressed={answer === option}
                  onClick={() => save({ kind: "answer", number: question.number, option })}>
                  <span className="bubble">{option}</span>
                  <span lang={question.language} className={question.language === "bn" ? "bengali-text" : ""}>{text}
                    {reveal && question.translation && <span className="bengali-text translation-line" lang="bn">{question.translation.options[i]}</span>}
                  </span>
                  {accepted && <Check size={17} aria-label="Accepted answer" />}
                </button>
              );
            })}
          </div>
          {error && <p className="notice" role="alert">{error}</p>}
          {expired && !attempt.finished_at && <button type="button" className="button primary" disabled={finishing} onClick={() => save({ kind: "refresh" })}>Finish expired exam</button>}
          {explanation && outcome && <div ref={feedbackRef} tabIndex={-1} aria-label="Answer feedback"><FeedbackPanel data={explanation} outcome={outcome} selected={answer} /></div>}
          <div className="solve-actions">
            <button className="button secondary small" type="button" disabled={blocked || index <= 0}
              onClick={() => navigate(attempt.numbers[index - 1])}><ArrowLeft size={16} /> Previous</button>
            {exam && answer && !attempt.finished_at && <button className="quiet-button small" type="button" disabled={blocked}
              onClick={() => save({ kind: "clear", number: question.number })}>Clear answer</button>}
            {attempt.finished_at ? <Link className="button primary small" href={results}>View results <ArrowRight size={16} /></Link> : (
              <button className="button secondary small" type="button" disabled={blocked || index === questions.length - 1}
                onClick={() => navigate(attempt.numbers[index + 1])}>Next <ArrowRight size={16} /></button>
            )}
          </div>
        </section>
        <aside className="panel navigator" aria-label="Question navigation">
          <h2><LayoutGrid size={18} /> Questions</h2>
          <div className="number-grid">
            {attempt.numbers.map((number) => (
              <button type="button" key={number} disabled={blocked} onClick={() => navigate(number)}
                className={attempt.answers[number] ? "number-answered" : ""} aria-current={attempt.position === number ? "step" : undefined}
                aria-label={`Question ${number}${attempt.answers[number] ? ", answered" : ""}${attempt.flags.includes(number) ? ", flagged" : ""}`}>
                {number}{attempt.flags.includes(number) && <Flag className="number-flag" size={10} />}
              </button>
            ))}
          </div>
          {exam && !attempt.finished_at && (
            <div className="submit-exam">
              {confirm ? (
                <>
                  <p role="status">{attempt.numbers.length - answered} unanswered. Submit this exam?</p>
                  <button className="button primary small" type="button" disabled={blocked} onClick={() => save({ kind: "finish", allowBlank: true })}>Submit now</button>
                  <button className="quiet-button small" type="button" onClick={() => setConfirm(false)}>Keep working</button>
                </>
              ) : <button className="button primary small" type="button" disabled={blocked}
                onClick={() => answered < attempt.numbers.length ? setConfirm(true) : save({ kind: "finish", allowBlank: false })}>Submit exam</button>}
            </div>
          )}
        </aside>
      </div>
    </main>
  );
}
