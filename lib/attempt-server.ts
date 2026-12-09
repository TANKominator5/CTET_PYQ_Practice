import { requireLearner } from "./supabase/server";
import type { Attempt } from "./attempt";

export const attemptColumns = "id,paper_id,paper_revision,mode,numbers,answers,flags,position,version,started_at,deadline_at,finished_at,score,maximum,outcomes";

export function attemptView(data: Attempt & { user_id?: string }): Attempt {
  const { user_id: _, ...attempt } = data;
  return attempt;
}

export async function attemptHistory(paperId?: string) {
  const { client } = await requireLearner();
  const { error: refreshError } = await client.rpc("ctet_refresh", { p_paper: paperId ?? null });
  if (refreshError) throw new Error(`Could not check active attempts: ${refreshError.message}`);
  const attempts: Attempt[] = [];
  const pageSize = 250;
  for (let offset = 0; ; offset += pageSize) {
    let query = client.from("ctet_attempts").select(attemptColumns).order("started_at", { ascending: false }).order("id");
    if (paperId) query = query.eq("paper_id", paperId);
    const { data, error } = await query.range(offset, offset + pageSize - 1);
    if (error) throw new Error(`Could not load attempts: ${error.message}`);
    attempts.push(...(data as Attempt[]));
    if (data.length < pageSize) return attempts;
  }
}

export async function solvedPaperIds() {
  const { client } = await requireLearner();
  const { error: refreshError } = await client.rpc("ctet_refresh", { p_paper: null });
  if (refreshError) throw new Error(`Could not check active attempts: ${refreshError.message}`);
  const ids = new Set<string>();
  const pageSize = 250;
  for (let offset = 0; ; offset += pageSize) {
    const { data, error } = await client.from("ctet_attempts").select("paper_id")
      .not("finished_at", "is", null).neq("mode", "revisit")
      .order("paper_id").order("id")
      .range(offset, offset + pageSize - 1);
    if (error) throw new Error(`Could not load attempts: ${error.message}`);
    for (const row of data ?? []) ids.add(row.paper_id);
    if (!data || data.length < pageSize) return [...ids];
  }
}

export async function readAttempt(id: string) {
  const { client } = await requireLearner();
  if (!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id)) return null;
  const { data, error } = await client.from("ctet_attempts").select(attemptColumns).eq("id", id).maybeSingle();
  if (error) throw new Error(`Could not load attempt: ${error.message}`);
  if (data?.deadline_at && !data.finished_at) {
    const { data: refreshed, error: refreshError } = await client.rpc("ctet_update", {
      p_id: id, p_version: data.version, p_action: "refresh",
    });
    if (refreshError) throw new Error(`Could not check the exam deadline: ${refreshError.message}`);
    return attemptView(refreshed as Attempt);
  }
  return data as Attempt | null;
}
