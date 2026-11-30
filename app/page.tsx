import { ArrowUpRight, BookOpen, ChartNoAxesCombined, Clock3, RotateCcw } from "lucide-react";
import Link from "next/link";
import { signIn } from "./auth/actions";
import { currentLearner } from "@/lib/supabase/server";
import { Sample } from "@/components/sample";
import { SiteHeader } from "@/components/site-header";

function GoogleIcon() {
  return (
    <svg viewBox="0 0 48 48" width="18" height="18" aria-hidden="true">
      <path fill="#4285f4" d="M43.61 24.46c0-1.36-.12-2.66-.35-3.92H24v7.42h11a9.4 9.4 0 0 1-4.08 6.17v5.13h6.62c3.88-3.57 6.07-8.84 6.07-14.8Z" />
      <path fill="#34a853" d="M24 44c5.5 0 10.12-1.82 13.54-4.74l-6.62-5.13c-1.83 1.23-4.18 1.96-6.92 1.96-5.32 0-9.83-3.59-11.44-8.42H5.72v5.29A20 20 0 0 0 24 44Z" />
      <path fill="#fbbc05" d="M12.56 27.67a12 12 0 0 1 0-7.34v-5.29H5.72a20 20 0 0 0 0 17.92l6.84-5.29Z" />
      <path fill="#ea4335" d="M24 11.91c2.99 0 5.67 1.03 7.78 3.05l5.83-5.83C34.1 5.86 29.5 4 24 4A20 20 0 0 0 5.72 15.04l6.84 5.29c1.61-4.83 6.12-8.42 11.44-8.42Z" />
    </svg>
  );
}

const modes = [
  { name: "Exam", icon: Clock3, detail: "Sit a timed paper. See your score and bilingual review when you submit." },
  { name: "Practice", icon: BookOpen, detail: "Check each answer as you go, with Bengali translations and topic notes." },
  { name: "Revisit", icon: RotateCcw, detail: "Return to the questions you got wrong the first time." },
];

export default async function Home({ searchParams }: { searchParams: Promise<{ login?: string }> }) {
  const [learner, { login }] = await Promise.all([currentLearner(), searchParams]);
  const message = login === "failed" ? "Google sign-in could not be completed. Try again."
    : login === "setup" ? "Google sign-in hasn’t been configured for this website yet."
    : login === "required" ? "Sign in to open the paper library or view your progress." : null;
  return (
    <>
      <SiteHeader signedIn={Boolean(learner)} />
      <main id="main">
        <div className="wrap hero">
          <div className="hero-copy">
            <span className="context-tag"><span className="status-dot" /> Past papers for classes I–V</span>
            <h1>Make every<br className="hero-break" /> question count.</h1>
            <p>Prepare for CTET Paper I with real past papers, Bengali explanations, and a second chance at every mistake.</p>
            <div className="hero-actions">
              {learner ? <Link className="button primary" href="/papers">Open the paper library <ArrowUpRight size={17} /></Link> : (
                <form action={signIn}><button type="submit" className="button google"><GoogleIcon /> Continue with Google</button></form>
              )}
              <span className="login-note"><ChartNoAxesCombined size={15} /> Pick up where you left off</span>
            </div>
            {message && <p className="notice" role="status">{message}</p>}
          </div>
          <Sample />
        </div>
        <div className="wrap modes-strip" aria-label="Study modes">
          {modes.map(({ name, icon: Icon, detail }) => (
            <div key={name}>
              <span className="mode-icon"><Icon size={19} /></span>
              <div><h2>{name}</h2><p>{detail}</p></div>
            </div>
          ))}
        </div>
      </main>
      <footer className="wrap site-footer"><span>Practice Desk</span><span>Independent CTET preparation website</span></footer>
    </>
  );
}
