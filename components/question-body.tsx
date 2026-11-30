import type { QuestionView } from "@/lib/content-types";

export function QuestionBody({ question, translated = false }: { question: QuestionView; translated?: boolean }) {
  const { language, text, translation, figure } = question;
  return (
    <>
      {text.passage && <details className="passage" open>
        <summary>{language === "bn" ? "পাঠ্যাংশ" : "Reading passage"}</summary>
        <div lang={language} className={`passage-text ${language === "bn" ? "bengali-text" : ""}`}>{text.passage}</div>
        {translated && translation?.passage && <div lang="bn" className="passage-text bengali-text">{translation.passage}</div>}
      </details>}
      <h2 lang={language} className={`question-stem ${language === "bn" ? "bengali-text" : ""}`}>{text.stem}</h2>
      {translated && translation && <p lang="bn" className="bengali-text translation-line question-translation">{translation.stem}</p>}
      {figure && <figure className="question-figure"><img src={figure.src} alt={figure.alt} /></figure>}
    </>
  );
}
