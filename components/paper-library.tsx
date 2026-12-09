"use client";

import { ArrowUpRight, BookCopy, Check, Search, SearchX } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import type { Paper } from "@/lib/content-types";

function languageLabel(paper: Paper) {
  return [
    paper.sections.includes("language1") && `${paper.language1} I`,
    paper.sections.includes("language2") && `${paper.language2} II`,
  ].filter(Boolean).join(" + ") || "Core subjects";
}

function preferredLanguages(paper: Paper) {
  return Number(paper.language1 === "English" && paper.language2 === "Bengali");
}

export function PaperLibrary({ papers, readyMarks, solvedPaperIds }: { papers: Paper[]; readyMarks: Record<string, number>; solvedPaperIds: string[] }) {
  const solved = new Set(solvedPaperIds);
  const [year, setYear] = useState<number | null>(null);
  const [query, setQuery] = useState("");
  const years = Array.from(new Set(papers.map((paper) => paper.year)));
  const visible = papers.filter((paper) => (year === null || paper.year === year) &&
    `${paper.session} ${paper.sitting} ${paper.label} ${languageLabel(paper)}`.toLowerCase().includes(query.trim().toLowerCase()));
  const groups = Map.groupBy(visible, (paper) => paper.session);

  return (
    <div className="library-layout">
      <aside className="filters" aria-label="Paper filters">
        <label className="search"><Search size={18} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search papers" /></label>
        <div className="year-list">
          <button type="button" aria-pressed={year === null} onClick={() => setYear(null)}>All years</button>
          {years.map((value) => <button type="button" key={value} aria-pressed={year === value} onClick={() => setYear(value)}>{value}</button>)}
        </div>
      </aside>
      <div className="catalog">
        {!visible.length && <div className="empty"><SearchX size={25} /><h2>No papers found</h2><p>Search by a shorter term, or try another year.</p></div>}
        {Array.from(groups, ([session, list]) => (
          <section key={session} className="session">
            <header><h2>{session}</h2><span>{list.length} {list.length === 1 ? "version" : "versions"}</span></header>
            <ul className="paper-table">
              {list.toSorted((a, b) => b.sitting.localeCompare(a.sitting) || b.label.localeCompare(a.label) ||
                preferredLanguages(b) - preferredLanguages(a)).map((paper) => {
                const isSolved = solved.has(paper.id);
                return (
                <li key={paper.id}>
                  <Link href={`/papers/${paper.id}`} className={isSolved ? "paper-solved" : undefined}>
                    <span className="paper-icon"><BookCopy size={19} /></span>
                    <span className="paper-name"><strong>{paper.label}{paper.sitting.length > 7 && ` · ${new Date(`${paper.sitting}T12:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" })}`}</strong>
                      <span>{languageLabel(paper)}{paper.partial ? " · Supplement only" : ""}</span></span>
                    <span className="paper-count">{readyMarks[paper.id] ?? paper.sections.length * 30} marks</span>
                    <span className={isSolved ? "badge solved" : paper.id in readyMarks ? "badge ready" : "badge"}>{isSolved ? <><Check size={12} /> Solved</> : paper.id in readyMarks ? "Ready" : "In review"}</span>
                    <ArrowUpRight size={17} className="paper-arrow" />
                  </Link>
                </li>
                );
              })}
            </ul>
          </section>
        ))}
      </div>
    </div>
  );
}
