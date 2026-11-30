"use client";

import { CheckCircle2, Languages, XCircle } from "lucide-react";
import { useState } from "react";

const answers = [
  ["Rank learners for the final report.", "চূড়ান্ত প্রতিবেদনের জন্য শিক্ষার্থীদের ক্রম নির্ধারণ করা।"],
  ["Find where learners need help and adjust teaching.", "শিক্ষার্থীদের কোথায় সাহায্য দরকার বুঝে পাঠদান বদলানো।"],
  ["Replace classroom activities with tests.", "শ্রেণিকক্ষের কার্যকলাপের বদলে পরীক্ষা নেওয়া।"],
  ["Certify achievement at the end of the term.", "টার্ম শেষে অর্জনের প্রত্যয়ন করা।"],
];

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
        <p className="sample-number">Question <strong>01</strong></p>
        <h2 id="sample-title">What is the purpose of formative assessment?</h2>
        <button className="quiet-button translate small" type="button" aria-expanded={translation}
          onClick={() => setTranslation(!translation)}><Languages size={15} /> {translation ? "Hide Bengali" : "Show Bengali"}</button>
        {translation && <p className="bengali-text sample-translation" lang="bn">গঠনমূলক মূল্যায়নের উদ্দেশ্য কী?</p>}
        <div className="sample-options">
          {answers.map(([english, bengali], index) => (
            <button key={english} type="button" aria-pressed={selected === index} onClick={() => setSelected(index)}
              className={`option ${selected === index ? index === 1 ? "option-correct" : "option-wrong" : ""}`}>
              <span className="bubble">{index + 1}</span>
              <span>{english}{translation && <span className="bengali-text translation-line" lang="bn">{bengali}</span>}</span>
            </button>
          ))}
        </div>
        {selected !== null && (
          <div className={`sample-feedback ${selected !== 1 ? "sample-feedback-wrong" : ""}`} role="status">
            {selected === 1 ? <CheckCircle2 size={18} /> : <XCircle size={18} />}
            <p className="bengali-text" lang="bn">গঠনমূলক মূল্যায়ন (formative assessment) শেখার মাঝেই পরবর্তী পাঠের দিশা দেয়।</p>
          </div>
        )}
      </div>
    </section>
  );
}
