import { ArrowUpRight, BookOpenCheck, ChartNoAxesCombined, RotateCcw } from "lucide-react";
import Link from "next/link";
import { SiteHeader } from "@/components/site-header";
import { breakdown, SectionStats } from "@/components/stats";
import { attemptHistory } from "@/lib/attempt-server";
import { revisitProgress, type Attempt } from "@/lib/attempt";
import { findPaper, readyPaperIds } from "@/lib/content";
import { modeNames } from "@/lib/content-types";

export const dynamic = "force-dynamic";

function Trend({ mode, attempts }: { mode: "exam" | "practice"; attempts: Attempt[] }) {
  const recent = attempts.filter((a) => a.mode === mode && (a.maximum ?? 0) > 0)
    .sort((a, b) => Date.parse(b.finished_at!) - Date.parse(a.finished_at!)).slice(0, 8).reverse();
  return (
    <section className="panel trend">
      <h2>{modeNames[mode]} trend</h2>
      {!recent.length ? <p className="muted">Complete a {mode} attempt to see a score here.</p> : (
        <ol>
          {recent.map((attempt) => {
            const percent = Math.round((attempt.score ?? 0) / attempt.maximum! * 100);
            const paper = findPaper(attempt.paper_id);
            return <li key={attempt.id}><Link href={`/attempt/${attempt.id}/results`}>
              <span><span>{paper?.session ?? "CTET Paper I"}</span><b>{percent}%</b></span>
              <progress aria-label={`${modeNames[mode]} score`} max={100} value={percent} />
            </Link></li>;
          })}
        </ol>
      )}
    </section>
  );
}

export default async function Dashboard() {
  const [attempts, ready] = await Promise.all([attemptHistory(), readyPaperIds()]);
  const complete = attempts.filter((a) => a.finished_at && a.mode !== "revisit");
  const active = attempts.filter((a) => !a.finished_at);
  const distinct = new Set(complete.map((a) => a.paper_id));
  const progress = Array.from(distinct, (id) => revisitProgress(attempts.filter((a) => a.paper_id === id)));
  const missed = progress.reduce((sum, p) => sum + p.missed, 0);
  const recovered = progress.reduce((sum, p) => sum + p.recovered, 0);
  const weaker = breakdown(complete).sort((a, b) => a.percentage - b.percentage);

  function attemptRow(a: Attempt, done: boolean) {
    const paper = findPaper(a.paper_id);
    return <Link key={a.id} href={`/attempt/${a.id}${done ? "/results" : ""}`}>
      <span>{paper?.session ?? "CTET Paper I"} · {paper?.label} · {modeNames[a.mode]}</span>
      <b>{done ? `${a.score}/${a.maximum}` : "Resume"} <ArrowUpRight size={14} /></b>
    </Link>;
  }

  return (
    <>
      <SiteHeader signedIn />
      <main id="main" className="wrap page">
        <header className="page-heading">
          <p className="kicker">Your study desk</p>
          <h1>My progress</h1>
          <p>Track completed papers, compare your scores, and see which sections need another look.</p>
        </header>
        <div className="dashboard-stats">
          <div className="panel"><BookOpenCheck size={20} /><p>Papers completed</p><strong>{distinct.size}<small> / {ready.length} ready</small></strong></div>
          <div className="panel"><ChartNoAxesCombined size={20} /><p>Exam and Practice attempts</p><strong>{complete.length}</strong></div>
          <div className="panel"><RotateCcw size={20} /><p>Revisit questions recovered</p><strong>{recovered}<small> / {missed}</small></strong></div>
        </div>
        {!attempts.length && <div className="empty"><BookOpenCheck size={25} /><h2>Your progress starts with a paper</h2><p>Choose a paper to start an Exam or Practice attempt.</p><Link className="button primary small" href="/papers">Browse papers</Link></div>}
        {active.length > 0 && <section className="panel history"><h2>In progress</h2>{active.map((a) => attemptRow(a, false))}</section>}
        <div className="results-layout">
          <Trend mode="exam" attempts={complete} />
          <Trend mode="practice" attempts={complete} />
        </div>
        {weaker.length > 0 && <section className="panel history"><h2>Sections to work on</h2><SectionStats sections={weaker} /></section>}
        {complete.length > 0 && <section className="panel history"><h2>Recent results</h2>{complete.slice(0, 10).map((a) => attemptRow(a, true))}</section>}
      </main>
    </>
  );
}
