import { notFound, redirect } from "next/navigation";
import { SiteHeader } from "@/components/site-header";
import { Solver } from "@/components/solver";
import { readAttempt } from "@/lib/attempt-server";
import { findPaper, loadEdition, questionFeedback, viewQuestion } from "@/lib/content";
import type { Feedback, QuestionView } from "@/lib/content-types";

export default async function SolvePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const attempt = await readAttempt(id);
  if (!attempt) notFound();
  if (attempt.finished_at) redirect(`/attempt/${id}/results`);
  const edition = await loadEdition(attempt.paper_id, attempt.paper_revision);
  const paper = findPaper(attempt.paper_id);
  if (!edition || !paper) notFound();
  const checked: Record<number, Feedback> = {};
  const questions: QuestionView[] = [];
  for (const number of attempt.numbers) {
    const question = edition.questions.find((item) => item.number === number);
    if (!question) notFound();
    questions.push(viewQuestion(question, attempt.mode));
    if (attempt.mode !== "exam" && attempt.answers[number]) checked[number] = questionFeedback(question, attempt.mode);
  }
  return (
    <>
      <SiteHeader signedIn />
      <Solver key={id} initial={attempt} questions={questions} checked={checked} openedAt={Date.now()} title={`${paper.session} · ${paper.label}`} />
    </>
  );
}
