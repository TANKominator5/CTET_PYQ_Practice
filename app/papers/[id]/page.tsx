import { ArrowLeft, BookOpen, Clock3, History, RotateCcw } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { startAttempt } from "@/app/attempt/actions";
import { SiteHeader } from "@/components/site-header";
import { attemptHistory } from "@/lib/attempt-server";
import { firstFinished, revisitProgress } from "@/lib/attempt";
import { findPaper, loadEdition } from "@/lib/content";
import { modeNames, sectionNames, type Mode, type Source } from "@/lib/content-types";
import { requireLearner } from "@/lib/supabase/server";

function SourceRecords({ label, records }: { label: string; records: Source[] }) {
  return (
    <div className="sources">
      <h3>{label}</h3>
      {records.map((source) => (
        <div key={source.file ?? source.name}>
          <p>{source.url ? <a href={source.url} rel="noreferrer">{source.name}</a> : source.name} <span className="badge">{source.kind}</span></p>
          {source.file && <small>{source.file}</small>}
        </div>
      ))}
      {!records.length && <p className="muted">No answer key is present in the source archive.</p>}
    </div>
  );
}

export default async function PaperDetails({ params, searchParams }: {
  params: Promise<{ id: string }>; searchParams: Promise<{ status?: string }>;
}) {
  await requireLearner();
  const [{ id }, { status }] = await Promise.all([params, searchParams]);
  const paper = findPaper(id);
  if (!paper) notFound();
  const [edition, attempts] = await Promise.all([loadEdition(id), attemptHistory(id)]);
  const partial = paper.partial;
  const completed = attempts.filter((attempt) => attempt.finished_at);
  const first = firstFinished(attempts);
  const { missed, recovered } = revisitProgress(attempts);
  const questionCount = paper.sections.length * 30;
  const generated = Array.from(new Set(edition?.questions.flatMap(({ solvedBy }) =>
    solvedBy ? [`${solvedBy.model} (reasoning effort: ${solvedBy.effort})`] : [],
  ) ?? []));
  const modes = [
    { id: "exam", icon: Clock3, description: "Timed CBT. Answers and feedback appear after you submit." },
    { id: "practice", icon: BookOpen, description: "Untimed. Check answers as you go and open Bengali translations." },
    { id: "revisit", icon: RotateCcw, description: "Untimed. Work through mistakes from your first completed attempt." },
  ] as const;

  function modeStatus(mode: Mode) {
    if (mode === "exam" && partial) return "Exam is unavailable for standalone supplements.";
    if (!edition) return "This paper is still in content review.";
    if (mode === "revisit" && !first) return "Complete an Exam or Practice attempt to unlock.";
    if (mode === "revisit" && !missed) return "No incorrect answers to revisit from your first attempt.";
    return null;
  }

  return (
    <>
      <SiteHeader signedIn />
      <main id="main" className="wrap page">
        <Link className="back-link" href="/papers"><ArrowLeft size={17} /> Paper library</Link>
        <header className="page-heading">
          <p className="kicker">{paper.session}</p>
          <h1>{paper.label}{paper.partial ? " · Bengali supplement" : ""}</h1>
          <p>{paper.sitting} · {paper.format} · {paper.partial ? "Partial paper" : "CTET Paper I"}</p>
        </header>
        {status && <p className="notice" role="alert">{status === "start" ? "Could not open this attempt. Try again." : "That mode is unavailable."}</p>}
        <div className="detail-layout">
          <section className="panel detail">
            <h2>Paper details</h2>
            <dl className="details-stats">
              <div><dt>Questions</dt><dd>{questionCount}</dd></div>
              <div><dt>Marks</dt><dd>{edition?.marks ?? questionCount}</dd></div>
              <div><dt>Exam time</dt><dd>{paper.partial ? "—" : "2 h 30 min"}</dd></div>
            </dl>
            <h3>Included sections</h3>
            <ul className="section-list">
              {paper.sections.map((section) => (
                <li key={section}><span>{sectionNames[section]}{section === "language1" ? ` · ${paper.language1}` : section === "language2" ? ` · ${paper.language2}` : ""}</span><span>30 questions</span></li>
              ))}
            </ul>
            {paper.omissions.length > 0 && <p className="muted">Omitted: {paper.omissions.join("; ")}.</p>}
            {paper.notes?.map((note) => <p key={note} className="muted">{note}</p>)}
            {edition && edition.marks < questionCount && (
              <div className="notice">
                <h3 className="!mt-0">Unscored questions</h3>
                {edition.questions.filter((question) => question.rule.kind === "unscored")
                  .map((question) => <p key={question.number}>Q{question.number}: {question.keyNote}</p>)}
              </div>
            )}
            <SourceRecords label="Question booklet" records={paper.sources} />
            <SourceRecords label="Answer key" records={paper.keys} />
            {generated.length > 0 && <div className="sources"><h3>Independently prepared answers</h3><ul>{generated.map((credit) => <li key={credit}>Solved by {credit}</li>)}</ul></div>}
          </section>
          <div className="mode-column">
            <h2>Choose a mode</h2>
            {!edition && <p className="notice">Questions, keys, translations, and study notes are being checked before this paper opens.</p>}
            {modes.map(({ id: mode, icon: Icon, description }) => {
              const unavailable = modeStatus(mode);
              const active = attempts.find((attempt) => attempt.mode === mode && !attempt.finished_at);
              return (
                <section className="panel mode-panel" key={mode}>
                  <h3><Icon size={19} /> {modeNames[mode]}</h3>
                  <p>{description}</p>
                  {mode === "revisit" && missed > 0 && <p className="muted">{recovered} of {missed} questions recovered</p>}
                  {active ? <Link className="button primary small" href={`/attempt/${active.id}`}>Resume {modeNames[mode]}</Link>
                    : unavailable ? <p className="blocked">{unavailable}</p>
                    : <form action={startAttempt.bind(null, id)}><button name="mode" value={mode} className="button primary small" type="submit">Start {modeNames[mode]}</button></form>}
                </section>
              );
            })}
          </div>
        </div>
        {completed.length > 0 && <section className="panel history">
          <h2><History size={20} /> Attempt history</h2>
          {completed.map((a) => <Link key={a.id} href={`/attempt/${a.id}/results`}><span>{modeNames[a.mode]} · {new Date(a.finished_at!).toLocaleDateString("en-GB", { timeZone: "Asia/Kolkata" })}</span><b>{a.score}/{a.maximum}</b></Link>)}
        </section>}
      </main>
    </>
  );
}
