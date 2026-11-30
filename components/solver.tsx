"use client";

import { ArrowLeft, ArrowRight, Check, Clock3, Flag, Languages, LayoutGrid } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { editAttempt } from "@/app/attempt/actions";
import { outcomeFor, type Attempt, type AttemptEdit } from "@/lib/attempt";
import { modeNames, sectionNames, type Feedback, type Option, type QuestionView } from "@/lib/content-types";
import { FeedbackPanel } from "./feedback";
import { QuestionBody } from "./question-body";

function formatTimer(seconds: number) {
  return [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60]
    .map((value) => String(value).padStart(2, "0")).join(":");
}

export function Solver({ initial, questions, checked, openedAt, title }: {
  initial: Attempt; questions: QuestionView[]; checked: Record<number, Feedback>; openedAt: number; title: string;
}) {
  const router = useRouter();
  const [attempt, setAttempt] = useState(initial);
  const [feedback, setFeedback] = useState(checked);
  const [revealed, setRevealed] = useState<number | null>(null);
  const [confirm, setConfirm] = useState(false);
  const [error, setError] = useState("");
  const [pending, startTransition] = useTransition();
  const [serverClock, setServerClock] = useState(openedAt);
  const offset = useRef<number | null>(null);
  const requestedTimeout = useRef(false);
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
  const remaining = attempt.deadline_at ? Math.max(0, Math.ceil((Date.parse(attempt.deadline_at) - serverClock) / 1000)) : null;

  const save = useCallback((edit: AttemptEdit) => {
    setError("");
    startTransition(async () => {
      try {
        const result = await editAttempt(attempt.id, attempt.version, edit);
        if ("error" in result) {
          setError(result.error);
          return;
        }
        offset.current = result.serverTime - Date.now();
        setServerClock(result.serverTime);
        const updated = result.attempt;
        setAttempt(updated);
        if (result.feedback) {
          const { number, data } = result.feedback;
          setFeedback((current) => ({ ...current, [number]: data }));
          if (edit.kind === "answer" && edit.number === number) {
            requestAnimationFrame(() => feedbackRef.current?.focus({ preventScroll: true }));
          }
        }
        if (edit.kind !== "refresh" && !updated.finished_at) {
          const didApply = edit.kind === "answer" ? updated.answers[edit.number] === edit.option
            : edit.kind === "position" ? updated.position === edit.number
            : edit.kind === "clear" ? !updated.answers[edit.number]
            : edit.kind === "flag" && attempt.flags.includes(edit.number) !== updated.flags.includes(edit.number);
          if (!didApply) setError("This attempt changed in another tab or device. Check the saved answers and try again.");
        }
        if (exam && updated.finished_at) router.replace(results);
        else if (edit.kind === "finish" || edit.kind === "refresh") setConfirm(false);
      } catch {
        setError("The connection was interrupted. Try saving again.");
      }
    });
  }, [attempt.flags, attempt.id, attempt.version, exam, results, router]);

  useEffect(() => {
    if (!exam || attempt.finished_at) return;
    if (offset.current === null) offset.current = openedAt - Date.now();
    const interval = window.setInterval(() => setServerClock(Date.now() + (offset.current ?? 0)), 250);
    return () => window.clearInterval(interval);
  }, [exam, attempt.finished_at, openedAt]);

  useEffect(() => {
    if (remaining === 0 && !pending && !attempt.finished_at && !requestedTimeout.current) {
      requestedTimeout.current = true;
      save({ kind: "refresh" });
    } else if (remaining !== null && remaining > 0) {
      requestedTimeout.current = false;
    }
  }, [remaining, pending, attempt.finished_at, save]);

  function navigate(number: number) {
    setRevealed(null);
    save({ kind: "position", number });
  }

  const blocked = pending || Boolean(attempt.finished_at) || remaining === 0;
  const selectLocked = blocked || (!exam && Boolean(answer));
  return (
    <main id="main" className="wrap page attempt-page">
      <header className="attempt-heading">
        <div>
          <Link className="back-link" href={`/papers/${attempt.paper_id}`}><ArrowLeft size={16} /> Paper details</Link>
          <h1>{title}</h1>
          <p>{modeNames[attempt.mode]} mode <span aria-hidden="true">·</span> {answered}/{attempt.numbers.length} answered</p>
        </div>
        {remaining !== null && <div className={`timer ${remaining <= 300 ? "timer-low" : ""}`} role="timer" aria-label="Time remaining">
          <Clock3 size={19} /><span>{formatTimer(remaining)}</span>
        </div>}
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
          {remaining === 0 && !attempt.finished_at && <button type="button" className="button primary" disabled={pending} onClick={() => save({ kind: "refresh" })}>Finish expired exam</button>}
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
