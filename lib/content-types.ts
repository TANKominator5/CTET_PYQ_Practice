export type Section = "cdp" | "math" | "evs" | "language1" | "language2";
export type Mode = "exam" | "practice" | "revisit";
export type Option = 1 | 2 | 3 | 4;
export type Four<T> = [T, T, T, T];

export const sectionNames: Record<Section, string> = {
  cdp: "Child development & pedagogy",
  math: "Mathematics",
  evs: "Environmental studies",
  language1: "Language I",
  language2: "Language II",
};

export const modeNames: Record<Mode, string> = {
  exam: "Exam",
  practice: "Practice",
  revisit: "Revisit",
};

export interface Source {
  file?: string;
  name: string;
  kind: "official" | "third-party" | "unverified" | "independent";
  url?: string;
}

export interface Paper {
  id: string;
  year: number;
  session: string;
  sitting: string;
  label: string;
  format: "Printed booklet" | "Original CBT";
  language1: string | null;
  language2: string | null;
  sections: Section[];
  omissions: string[];
  partial: boolean;
  sources: Source[];
  keys: Source[];
  notes?: string[];
}

export interface Wording {
  stem: string;
  options: Four<string>;
  passage?: string;
}

export type ScoringRule =
  | { kind: "choices"; options: Option[] }
  | { kind: "bonus" }
  | { kind: "unscored" };

export interface Question {
  number: number;
  section: Section;
  language: "en" | "bn";
  text: Wording;
  translation?: Wording;
  figure?: { src: string; alt: string };
  source: { file: string; page: number; id?: string };
  rule: ScoringRule;
  keyNote?: string;
  solvedBy?: { model: string; effort: string };
  explanation: {
    en?: { reasons: Four<string>; note: string };
    bn: { reasons: Four<string>; note: string };
  };
}

export type QuestionView = Omit<Question, "rule" | "keyNote" | "solvedBy" | "explanation">;
export type Feedback = Pick<Question, "rule" | "keyNote" | "solvedBy" | "explanation">;
