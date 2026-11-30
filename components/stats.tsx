import { sectionNames, type Section } from "@/lib/content-types";
import { questionSection } from "@/lib/content";
import type { Attempt } from "@/lib/attempt";

export function breakdown(attempts: Attempt[]) {
  const totals = new Map<Section, { correct: number; max: number; wrong: number; blank: number }>();
  for (const attempt of attempts) for (const [number, status] of Object.entries(attempt.outcomes ?? {})) {
    if (status === "unscored") continue;
    const section = questionSection(Number(number));
    const total = totals.get(section) ?? { correct: 0, max: 0, wrong: 0, blank: 0 };
    total.max += 1;
    if (status === "correct" || status === "bonus") total.correct += 1;
    if (status === "wrong") total.wrong += 1;
    if (status === "blank") total.blank += 1;
    totals.set(section, total);
  }
  return Array.from(totals, ([section, total]) => ({ section, ...total, percentage: total.correct / total.max * 100 }));
}

export function SectionStats({ sections }: { sections: ReturnType<typeof breakdown> }) {
  return (
    <ul className="bar-list">
      {sections.map(({ section, correct, max, percentage, wrong, blank }) => (
        <li key={section}>
          <div><span>{sectionNames[section]}</span><b>{correct}/{max}</b></div>
          <progress max={100} value={percentage} aria-label={sectionNames[section]} />
          <small>{wrong} incorrect · {blank} unanswered</small>
        </li>
      ))}
    </ul>
  );
}
