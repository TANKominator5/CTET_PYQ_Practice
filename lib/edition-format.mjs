export function unpackEdition(edition) {
  if (Array.isArray(edition)) return edition;
  return edition.questions.map(({ passageId, sourcePage, ...question }) => ({
    ...question,
    text: passageId ? { ...question.text, passage: edition.passages?.[passageId] } : question.text,
    source: question.source ?? { file: edition.sourceFile, page: sourcePage },
    solvedBy: question.solvedBy ?? (question.rule?.kind === "choices" ? edition.solvedBy : undefined),
  }));
}
