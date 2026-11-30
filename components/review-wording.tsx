"use client";

import { Languages } from "lucide-react";
import { useState } from "react";
import type { QuestionView } from "@/lib/content-types";
import { QuestionBody } from "./question-body";

export function ReviewWording({ question }: { question: QuestionView }) {
  const [translated, setTranslated] = useState(false);
  return (
    <>
      {question.translation && (
        <button className="quiet-button small mb-2" type="button" aria-expanded={translated} onClick={() => setTranslated(!translated)}>
          <Languages size={16} /> {translated ? "Hide Bengali" : "Show Bengali"}
        </button>
      )}
      <QuestionBody question={question} translated={translated} />
      <ol className="review-options" lang={question.language}>
        {question.text.options.map((option, i) => (
          <li className={question.language === "bn" ? "bengali-text" : undefined} key={i}>
            {option}
            {translated && question.translation && <span className="bengali-text translation-line" lang="bn">{question.translation.options[i]}</span>}
          </li>
        ))}
      </ol>
    </>
  );
}
