import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { unpackEdition } from "../lib/edition-format.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const read = (file) => readFileSync(path.join(root, file), "utf8");
const catalog = JSON.parse(read("data/catalog.json"));
const papers = new Map(catalog.map((paper) => [paper.id, paper]));
const sectionOrder = ["cdp", "math", "evs", "language1", "language2"];
const ready = [];
const errors = [];
const nonempty = (value) => typeof value === "string" && value.trim().length > 0;
const four = (items) => Array.isArray(items) && items.length === 4 && items.every(nonempty);
const wording = (item) => nonempty(item?.stem) && four(item?.options) && (!("passage" in item) || nonempty(item.passage));
const validId = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

if (papers.size !== catalog.length || !catalog.length) errors.push("The catalog is empty or contains duplicate IDs.");
for (const paper of catalog) {
  if (!validId.test(paper.id) || !paper.sources?.length || !paper.sections?.length ||
      new Set(paper.sections).size !== paper.sections.length || !paper.sections.every((section) => sectionOrder.includes(section))) {
    errors.push(`Invalid paper metadata: ${paper.id}`);
  }
}
const directory = path.join(root, "data", "papers");
const files = existsSync(directory) ? readdirSync(directory).filter((file) => file.endsWith(".json")) : [];
for (const file of files) {
  const id = file.split(".")[0];
  const paper = papers.get(id);
  if (!paper) {
    errors.push(`Unknown paper file: ${file}`);
    continue;
  }
  const text = read(`data/papers/${file}`);
  const revision = createHash("sha256").update(text).digest("hex").slice(0, 16);
  if (file !== `${id}.json` && file !== `${id}.${revision}.json`) errors.push(`${file}: incorrect edition revision.`);
  const questions = unpackEdition(JSON.parse(text));
  const expected = sectionOrder.flatMap((section, i) =>
    paper.sections.includes(section) ? Array.from({ length: 30 }, (_, index) => i * 30 + index + 1) : []);
  if (!Array.isArray(questions) || JSON.stringify(questions.map((q) => q.number)) !== JSON.stringify(expected)) {
    errors.push(`${file}: question numbers do not match the included sections in order.`);
    continue;
  }
  for (const q of questions) {
    const at = `${file} Q${q.number}`;
    const section = sectionOrder[Math.floor((q.number - 1) / 30)];
    const language = (section === "language1" && paper.language1 === "Bengali") || section === "language2" ? "bn" : "en";
    if (q.section !== section || q.language !== language || !wording(q.text)) errors.push(`${at}: invalid subject, wording, or language.`);
    if (language === "en" && (!wording(q.translation) || !/\p{Script=Bengali}/u.test(q.translation.stem) ||
      (q.text?.passage && !q.translation.passage))) errors.push(`${at}: Bengali question, options, and passage translations are required.`);
    if (language === "bn" && (!/\p{Script=Bengali}/u.test(q.text?.stem ?? "") || q.translation)) errors.push(`${at}: Bengali subject wording must be original.`);
    if (!paper.sources.some(({ file: source }) => source === q.source?.file) || !Number.isInteger(q.source.page) || q.source.page < 1) {
      errors.push(`${at}: source file and one-based PDF page are required.`);
    }
    if (q.figure && (!/^\/figures\/[a-z0-9/_-]+\.(?:png|webp|jpg)$/i.test(q.figure.src) ||
      !nonempty(q.figure.alt) || !existsSync(path.join(root, "public", q.figure.src)))) errors.push(`${at}: missing or invalid source figure.`);
    for (const language of paper.partial ? ["bn"] : ["en", "bn"]) {
      const explanation = q.explanation?.[language];
      if (!four(explanation?.reasons) || !nonempty(explanation?.note) ||
        (language === "bn" && (!/\p{Script=Bengali}/u.test(explanation.note) || !/[a-z]/i.test(explanation.note)))) {
        errors.push(`${at}: option-by-option ${language} reasons and a topic note are required.`);
      }
    }
    const rule = q.rule;
    const validOptions = Array.isArray(rule?.options) && rule.options.length > 0 && new Set(rule.options).size === rule.options.length &&
      rule.options.every((option) => Number.isInteger(option) && option >= 1 && option <= 4);
    if (!((rule?.kind === "choices" && validOptions) || (["unscored", "bonus"].includes(rule?.kind) && nonempty(q.keyNote)))) {
      errors.push(`${at}: invalid scoring rule, or missing explanation for an exception.`);
    }
    if ((q.solvedBy && (!nonempty(q.solvedBy.model) || !nonempty(q.solvedBy.effort))) ||
      (!paper.keys.length && rule?.kind === "choices" && !q.solvedBy)) {
      errors.push(`${at}: independently generated answers require model and reasoning-effort provenance.`);
    }
  }
  ready.push({ id, revision, exam: paper.partial ? null : 9000, rules: Object.fromEntries(questions.map((q) => [q.number, q.rule])) });
}

if (errors.length) {
  console.error(errors.join("\n"));
  process.exitCode = 1;
} else if (process.argv.includes("--sql")) {
  const quote = (value) => `'${value.replaceAll("'", "''")}'`;
  for (const { id, revision, exam, rules } of ready) {
    process.stdout.write(`insert into ctet_private.paper_editions (paper_id, revision, exam_seconds, rules) values (${quote(id)}, ${quote(revision)}, ${exam ?? "null"}, ${quote(JSON.stringify(rules))}::jsonb) on conflict (paper_id, revision) do nothing;\n`);
  }
} else {
  console.log(`${papers.size} catalog variants; ${files.filter((file) => file.split(".").length === 2).length} reviewed editions ready for publishing.`);
}
