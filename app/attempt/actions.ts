"use server";

import { redirect } from "next/navigation";
import { loadEdition, questionFeedback } from "@/lib/content";
import { requireLearner } from "@/lib/supabase/server";
import { attemptView } from "@/lib/attempt-server";
import type { Attempt, AttemptEdit } from "@/lib/attempt";
import type { Feedback } from "@/lib/content-types";

export async function startAttempt(paperId: string, form: FormData) {
  const { client } = await requireLearner();
  const mode = form.get("mode");
  const edition = await loadEdition(paperId);
  if (!edition || (mode !== "exam" && mode !== "practice" && mode !== "revisit")) {
    redirect(`/papers/${encodeURIComponent(paperId)}?status=unavailable`);
  }
  const { data, error } = await client.rpc("ctet_start", {
    p_paper: paperId, p_revision: edition.revision, p_mode: mode,
  });
  if (error || !data) {
    console.error("Could not start CTET attempt:", error?.message);
    redirect(`/papers/${encodeURIComponent(paperId)}?status=start`);
  }
  redirect(`/attempt/${(data as Attempt).id}`);
}

export async function editAttempt(
  id: string, version: number, edit: AttemptEdit,
): Promise<{ attempt: Attempt; feedback?: { number: number; data: Feedback }; serverTime: number } | { error: string }> {
  const { client } = await requireLearner();
  const { data, error } = await client.rpc("ctet_update", {
    p_id: id,
    p_version: version,
    p_action: edit.kind,
    p_number: "number" in edit ? edit.number : null,
    p_option: edit.kind === "answer" ? edit.option : null,
    p_allow_blank: edit.kind === "finish" && edit.allowBlank,
  });
  if (error || !data) return { error: "Could not save your change. Try again." };
  const attempt = attemptView(data as Attempt);
  let feedback: { number: number; data: Feedback } | undefined;
  const number = attempt.position;
  if (attempt.mode !== "exam" && attempt.answers[number]) {
    const edition = await loadEdition(attempt.paper_id, attempt.paper_revision);
    const question = edition?.questions.find((item) => item.number === number);
    if (question) feedback = { number, data: questionFeedback(question, attempt.mode) };
  }
  return { attempt, feedback, serverTime: Date.now() };
}
