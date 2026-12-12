import { createHash } from "node:crypto";
import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { cache } from "react";
import archive from "@/data/catalog.json";
import type { Feedback, Mode, Paper, Question, QuestionView, Section } from "./content-types";
import { unpackEdition } from "./edition-format.mjs";

const directory = path.join(process.cwd(), "data", "papers");

export const papers: Paper[] = archive as Paper[];
export const findPaper = (id: string) => papers.find((paper) => paper.id === id);

export function questionSection(number: number): Section {
  if (number <= 30) return "cdp";
  if (number <= 60) return "math";
  if (number <= 90) return "evs";
  if (number <= 120) return "language1";
  return "language2";
}

type Edition = { revision: string; questions: Question[]; marks: number };

// A revision is the hash of the file's contents, so a parsed revision never goes
// stale. Keep the most recently used ones across requests: answering a question
// otherwise re-reads, hashes and parses the whole paper on every click.
const recentEditions = new Map<string, Promise<Edition | null>>();
const recentEditionLimit = 12;

export const loadEdition = cache((id: string, revision?: string): Promise<Edition | null> => {
  if (!revision) return readEdition(id);
  const key = `${id}:${revision}`;
  let edition = recentEditions.get(key);
  if (edition) {
    recentEditions.delete(key);
  } else {
    edition = readEdition(id, revision);
    edition.then((value) => { if (!value) recentEditions.delete(key); }, () => recentEditions.delete(key));
  }
  recentEditions.set(key, edition);
  while (recentEditions.size > recentEditionLimit) recentEditions.delete(recentEditions.keys().next().value!);
  return edition;
});

async function readEdition(id: string, revision?: string): Promise<Edition | null> {
  if (!findPaper(id) || (revision && !/^[a-f0-9]{16}$/.test(revision))) return null;
  try {
    const file = revision ? `${id}.${revision}.json` : `${id}.json`;
    let text: string;
    try {
      text = await readFile(path.join(directory, file), "utf8");
    } catch (error) {
      if (!revision || (error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
      text = await readFile(path.join(directory, `${id}.json`), "utf8");
    }
    const hash = createHash("sha256").update(text).digest("hex").slice(0, 16);
    if (revision && hash !== revision) return null;
    const questions = unpackEdition(JSON.parse(text)) as Question[];
    return { revision: hash, questions, marks: questions.filter((q) => q.rule.kind !== "unscored").length };
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw error;
  }
}

export const readyPaperIds = cache(async () => {
  try {
    const entries = new Set(await readdir(directory));
    return papers.filter((paper) => entries.has(`${paper.id}.json`)).map((paper) => paper.id);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw error;
  }
});

export function viewQuestion(question: Question, mode: Mode): QuestionView {
  const { number, section, language, text, figure, source, translation } = question;
  return { number, section, language, text, figure, source, translation: mode === "exam" ? undefined : translation };
}

export function questionFeedback(question: Question, mode: Mode): Feedback {
  const { rule, keyNote, solvedBy, explanation } = question;
  return {
    rule, keyNote, solvedBy,
    explanation: mode === "exam" ? explanation : { bn: explanation.bn },
  };
}
