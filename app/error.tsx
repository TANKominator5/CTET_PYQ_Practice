"use client";

import Link from "next/link";

export default function ErrorPage({ reset }: { reset: () => void }) {
  return (
    <main id="main" className="wrap page">
      <div className="empty">
        <h1 className="text-2xl font-bold">This page didn’t load</h1>
        <p>Your saved progress is still available when the connection returns.</p>
        <button className="button primary small" type="button" onClick={reset}>Try again</button>{" "}
        <Link className="button secondary small" href="/">Return to home</Link>
      </div>
    </main>
  );
}
