import type { QuestionView } from "@/lib/content-types";

function questionText(text: string) {
  // Render only the underline notation used for words a question refers to.
  return text.split(/<u>([^<>]+)<\/u>/).map((part, index) =>
    index % 2 === 1 ? <u key={index}>{part}</u> : part
  );
}

export function QuestionBody({ question, translated = false }: { question: QuestionView; translated?: boolean }) {
  const { language, text, translation, figure } = question;
  return (
    <>
      {text.passage && <details className="passage" open>
        <summary>{language === "bn" ? "পাঠ্যাংশ" : "Reading passage"}</summary>
        <div lang={language} className={`passage-text ${language === "bn" ? "bengali-text" : ""}`}>{questionText(text.passage)}</div>
        {translated && translation?.passage && <div lang="bn" className="passage-text bengali-text">{questionText(translation.passage)}</div>}
      </details>}
      <h2 lang={language} className={`question-stem ${language === "bn" ? "bengali-text" : ""}`}>{questionText(text.stem)}</h2>
      {translated && translation && <p lang="bn" className="bengali-text translation-line question-translation">{questionText(translation.stem)}</p>}
      {figure && <figure className="question-figure"><img src={figure.src} alt={figure.alt} /></figure>}
    </>
  );
}
