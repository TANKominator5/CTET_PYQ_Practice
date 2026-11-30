import type { Mode, Option, Question } from "./content-types";

export type Outcome = "correct" | "wrong" | "blank" | "bonus" | "unscored";

export interface Attempt {
  id: string;
  paper_id: string;
  paper_revision: string;
  mode: Mode;
  numbers: number[];
  answers: Record<string, Option>;
  flags: number[];
  position: number;
  version: number;
  started_at: string;
  deadline_at: string | null;
  finished_at: string | null;
  score: number | null;
  maximum: number | null;
  outcomes: Record<string, Outcome> | null;
}

export type AttemptEdit =
  | { kind: "answer"; number: number; option: Option }
  | { kind: "position" | "flag" | "clear"; number: number }
  | { kind: "finish"; allowBlank: boolean }
  | { kind: "refresh" };

export function outcomeFor(rule: Question["rule"], choice?: Option): Outcome {
  if (rule.kind === "bonus") return "bonus";
  if (rule.kind === "unscored") return "unscored";
  return choice ? (rule.options.includes(choice) ? "correct" : "wrong") : "blank";
}

export const outcomeName: Record<Outcome, string> = {
  correct: "Correct",
  wrong: "Incorrect",
  blank: "Unanswered",
  bonus: "Mark awarded",
  unscored: "Unscored",
};

export function firstFinished(attempts: Attempt[]) {
  return attempts.filter((a) => a.mode !== "revisit" && a.finished_at).sort((a, b) =>
    Date.parse(a.finished_at!) - Date.parse(b.finished_at!) || a.id.localeCompare(b.id),
  )[0];
}

export function revisitProgress(attempts: Attempt[]) {
  const original = firstFinished(attempts);
  const missed = Object.entries(original?.outcomes ?? {}).filter(([, status]) => status === "wrong").map(([number]) => number);
  const recovered = missed.filter((number) => attempts.some((a) => a.mode === "revisit" && a.outcomes?.[number] === "correct"));
  return { missed: missed.length, recovered: recovered.length };
}
