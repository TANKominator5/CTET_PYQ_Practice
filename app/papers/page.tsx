import type { Metadata } from "next";
import { SiteHeader } from "@/components/site-header";
import { PaperLibrary } from "@/components/paper-library";
import { solvedPaperIds } from "@/lib/attempt-server";
import { loadEdition, papers, readyPaperIds } from "@/lib/content";
import { requireLearner } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Paper library" };
export const dynamic = "force-dynamic";

export default async function PaperList() {
  await requireLearner();
  const [ready, solved] = await Promise.all([readyPaperIds(), solvedPaperIds()]);
  const readyMarks = Object.fromEntries(await Promise.all(ready.map(async (id) => [id, (await loadEdition(id))?.marks ?? 0])));
  return (
    <>
      <SiteHeader signedIn />
      <main id="main" className="wrap page">
        <header className="page-heading">
          <p className="kicker">CTET Paper I</p>
          <h1>Paper library</h1>
          <p>Choose a session and a paper. Open its details to see the sections, sources, and modes.</p>
        </header>
        <PaperLibrary papers={papers} readyMarks={readyMarks} solvedPaperIds={solved} />
      </main>
    </>
  );
}
