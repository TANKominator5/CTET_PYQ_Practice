import { CheckCircle2, CircleHelp, XCircle } from "lucide-react";
import { outcomeName, type Outcome } from "@/lib/attempt";
import type { Feedback, Option } from "@/lib/content-types";

export function FeedbackPanel({ data, outcome, selected, bilingual = false }: {
  data: Feedback; outcome: Outcome; selected?: Option; bilingual?: boolean;
}) {
  const Icon = outcome === "correct" || outcome === "bonus" ? CheckCircle2
    : outcome === "wrong" ? XCircle : CircleHelp;
  const languages = bilingual && data.explanation.en ? (["en", "bn"] as const) : (["bn"] as const);
  return (
    <div className="explanation">
      <div className={`feedback-heading feedback-${outcome}`}>
        <Icon size={19} /><strong>{outcomeName[outcome]}</strong>
        {data.rule.kind === "choices" && <span>Accepted: {data.rule.options.join(", ")}</span>}
      </div>
      {selected != null && <p className="muted">Your answer: option {selected}</p>}
      {data.keyNote && <p className="notice">{data.keyNote}</p>}
      {data.solvedBy && <p className="muted">Solved by {data.solvedBy.model} (reasoning effort: {data.solvedBy.effort})</p>}
      {languages.map((language) => (
        <div key={language} lang={language} className={language === "bn" ? "bengali-text" : undefined}>
          <h3>{language === "bn" ? "ব্যাখ্যা" : "Why these options"}</h3>
          <ol className="reasons">
            {data.explanation[language]!.reasons.map((text, index) => <li key={index}><b>{index + 1}.</b> {text}</li>)}
          </ol>
          <div className="topic-note">
            <h4>{language === "bn" ? "বিষয়টি মনে রাখুন" : "Topic to remember"}</h4>
            <p>{data.explanation[language]!.note}</p>
          </div>
        </div>
      ))}
    </div>
  );
}
