import { ArrowLeft, ArrowRight, BookOpenCheck, RotateCcw } from "lucide-react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { SiteHeader } from "@/components/site-header";
import { FeedbackPanel } from "@/components/feedback";
import { QuestionBody } from "@/components/question-body";
import { breakdown, SectionStats } from "@/components/stats";
import { attemptHistory, readAttempt } from "@/lib/attempt-server";
import { outcomeName, revisitProgress, type Outcome } from "@/lib/attempt";
import { findPaper, loadEdition, questionFeedback, viewQuestion } from "@/lib/content";
import { modeNames } from "@/lib/content-types";

export default async function Results({ params, searchParams }: {
  params: Promise<{ id: string }>; searchParams: Promise<{ filter?: string }>;
}) {
  const [{ id }, { filter }] = await Promise.all([params, searchParams]);
  const attempt = await readAttempt(id);
  if (!attempt) notFound();
  if (!attempt.finished_at) redirect(`/attempt/${id}`);
  const paper = findPaper(attempt.paper_id);
  const edition = await loadEdition(attempt.paper_id, attempt.paper_revision);
  if (!paper || !edition || !attempt.outcomes) notFound();
  const history = await attemptHistory(paper.id);
  const revisit = revisitProgress(history);
  const all = Object.values(attempt.outcomes);
  const filters = ["all", "wrong", "blank", "correct", "bonus", "unscored"] as const;
  const selected = filters.find((item) => item === filter) ?? "all";
  const visible = edition.questions.filter((q) => {
    const outcome = attempt.outcomes?.[q.number];
    return outcome && (selected === "all" || selected === outcome);
  });
  const count = (outcome: Outcome) => all.filter((item) => item === outcome).length;

  return (
    <>
      <SiteHeader signedIn />
      <main id="main" className="wrap page">
        <Link className="back-link" href={`/papers/${paper.id}`}><ArrowLeft size={16} /> Paper details</Link>
        <header className="page-heading">
          <p className="kicker">{paper.session} · {paper.label}</p>
          <h1>{modeNames[attempt.mode]} results</h1>
          <p>See how you scored and use the question review to understand each answer.</p>
        </header>
        <div className="results-layout">
          <section className="panel result-score">
            <p className="kicker">Your score</p>
            <p className="big-score">{attempt.score}<span> / {attempt.maximum}</span></p>
            <dl className="result-counts">
              <div><dt>Correct</dt><dd>{count("correct")}</dd></div>
              <div><dt>Incorrect</dt><dd>{count("wrong")}</dd></div>
              <div><dt>Unanswered</dt><dd>{count("blank")}</dd></div>
              {count("bonus") > 0 && <div><dt>Marks awarded to all</dt><dd>{count("bonus")}</dd></div>}
              {count("unscored") > 0 && <div><dt>Unscored</dt><dd>{count("unscored")}</dd></div>}
            </dl>
            {revisit.missed > 0 && <Link className="button secondary small" href={`/papers/${paper.id}`}><RotateCcw size={16} /> Revisit {revisit.missed} first-attempt mistakes</Link>}
          </section>
          <section className="panel section-performance">
            <h2>Section performance</h2>
            <SectionStats sections={breakdown([attempt])} />
          </section>
        </div>
        <section className="review" id="review">
          <h2><BookOpenCheck size={23} /> Question review</h2>
          <nav className="review-filters" aria-label="Filter the question review">
            {filters.filter((item) => item === "all" || count(item) > 0).map((item) => (
              <Link key={item} aria-current={selected === item ? "page" : undefined}
                href={`/attempt/${id}/results?filter=${item}#review`}>{item === "all" ? "All" : outcomeName[item]} ({item === "all" ? all.length : count(item)})</Link>
            ))}
          </nav>
          {visible.map((question) => {
            const outcome = attempt.outcomes![question.number];
            const answer = attempt.answers[question.number];
            return (
              <details key={question.number} className="panel review-question">
                <summary><b>Q{question.number}</b><span className={question.language === "bn" ? "bengali-text" : ""} lang={question.language}>{question.text.stem.split("\n")[0]}</span><span className={`badge feedback-${outcome}`}>{outcomeName[outcome]}</span></summary>
                <div className="review-body">
                  <QuestionBody question={viewQuestion(question, attempt.mode)} />
                  <ol className="review-options" lang={question.language}>
                    {question.text.options.map((option, i) => <li className={question.language === "bn" ? "bengali-text" : undefined} key={i}>{option}</li>)}
                  </ol>
                  <FeedbackPanel data={questionFeedback(question, attempt.mode)} outcome={outcome} selected={answer} bilingual={attempt.mode === "exam"} />
                </div>
              </details>
            );
          })}
          {!visible.length && <p className="notice">There are no questions in this category.</p>}
        </section>
        <Link className="button secondary" href="/dashboard">See overall progress <ArrowRight size={16} /></Link>
      </main>
    </>
  );
}
