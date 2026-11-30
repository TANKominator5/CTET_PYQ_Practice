"use client";

import { CheckCircle2, Languages, XCircle } from "lucide-react";
import { useState } from "react";

const answers = [
  ["Only quantitative parameters give ‘correct’ feedback.", "কেবল পরিমাণগত মানদণ্ডই ‘সঠিক’ প্রতিক্রিয়া দেয়।"],
  ["Qualitative parameters are biased and subjective.", "গুণগত মানদণ্ড পক্ষপাতদুষ্ট ও ব্যক্তিনির্ভর।"],
  ["Learners should also be involved in the process of assessment.", "মূল্যায়ন প্রক্রিয়ায় শিক্ষার্থীদেরও অংশ নেওয়া উচিত।"],
  ["Competition is essential for learning.", "শেখার জন্য প্রতিযোগিতা অপরিহার্য।"],
];
// CBSE, 8 February 2026, Paper I Set B, Q9 (booklet page 4 and final key page 1).
const correctIndex = 2;

export function Sample() {
  const [translation, setTranslation] = useState(false);
  const [selected, setSelected] = useState<number | null>(null);

  return (
    <section className="sample" aria-labelledby="sample-title">
      <div className="sample-top">
        <p className="sample-tab">Try a sample</p>
        <span className="sample-subject">Child development & pedagogy</span>
      </div>
      <div className="sample-body">
        <p className="sample-number">8 February 2026 · Set B · <strong>Q9</strong></p>
        <h2 id="sample-title">Formative assessment assumes that:</h2>
        <button className="quiet-button translate small" type="button" aria-expanded={translation}
          onClick={() => setTranslation(!translation)}><Languages size={15} /> {translation ? "Hide Bengali" : "Show Bengali"}</button>
        {translation && <p className="bengali-text sample-translation" lang="bn">গঠনমূলক মূল্যায়ন ধরে নেয় যে—</p>}
        <div className="sample-options">
          {answers.map(([english, bengali], index) => (
            <button key={english} type="button" aria-pressed={selected === index} onClick={() => setSelected(index)}
              className={`option ${selected !== null && index === correctIndex ? "option-correct" : selected === index ? "option-wrong" : ""}`}>
              <span className="bubble">{index + 1}</span>
              <span>{english}{translation && <span className="bengali-text translation-line" lang="bn">{bengali}</span>}</span>
            </button>
          ))}
        </div>
        {selected !== null && (
          <div className={`sample-feedback ${selected !== correctIndex ? "sample-feedback-wrong" : ""}`} role="status">
            {selected === correctIndex ? <CheckCircle2 size={18} /> : <XCircle size={18} />}
            <div>
              <strong>{selected === correctIndex ? "Correct" : "Incorrect. The accepted answer is option 3."}</strong>
              <p className="bengali-text" lang="bn">গঠনমূলক মূল্যায়নে (formative assessment) শিক্ষার্থীর আত্মমূল্যায়ন (self-assessment) ও শিক্ষকের প্রতিক্রিয়া—দুটিই পরের শেখার ধাপ ঠিক করতে সাহায্য করে।</p>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
