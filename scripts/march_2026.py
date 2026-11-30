"""Assemble the March 2026 re-exam editions from source text and reviewed notes."""

import argparse
import json
import re
from collections import Counter
from pathlib import Path

import pymupdf

from catalog import ARCHIVES, ROOT
from extract_sources import extract_key, section

BASE = "2026-03-01"
QUESTION = re.compile(r"^\s*(\d{1,3})\.\s*(?=[A-Za-z\d‘“]|$)")
OPTION = re.compile(r"\(([1-4])\)\s*")
HINDI = re.compile(r"[\u0900-\u097f]")
FOOTER = re.compile(r"ACF-26-I|\bP-I\b")
ASSERTION_CHOICES = (
    (r"both.*false", "A ও R উভয়ই মিথ্যা।"),
    (r"both.*not the correct explanation", "A ও R উভয়ই সত্য, তবে R দিয়ে A-এর সঠিক ব্যাখ্যা হয় না।"),
    (r"both.*correct explanation", "A ও R উভয়ই সত্য এবং R দিয়ে A-এর সঠিক ব্যাখ্যা হয়।"),
    (r"\(a\) is true.*false", "A সত্য, কিন্তু R মিথ্যা।"),
    (r"\(a\) is false.*true", "A মিথ্যা, কিন্তু R সত্য।"),
)


def clean(value):
    return re.sub(r"\s+", " ", value).strip()


def resolve(parts):
    return clean(" ".join(parts))


def read_questions(file, english=False):
    """The March printed booklets present English before Hindi in the core."""
    questions = {}
    with pymupdf.open(file) as pdf:
        for page_number, page in enumerate(pdf, 1):
            if english and not 33 <= page_number <= 37:
                continue
            if not english and page_number == 1:
                continue
            current = None
            options = None
            option = None
            for line in page.get_text().splitlines():
                line = line.strip()
                match = QUESTION.match(line)
                if match:
                    number = int(match[1])
                    if number in questions:
                        return questions
                    if number not in (range(91, 121) if english else range(1, 91)):
                        return questions
                    current = {"page": page_number, "stem": [], "options": [[], [], [], []]}
                    options = current["options"]
                    option = None
                    questions[number] = current
                    line = line[match.end():]
                if not current or not line:
                    continue
                if HINDI.search(line):
                    current = None
                    continue
                if FOOTER.search(line) or re.fullmatch(r"\(\s*\d{1,2}\s*\)", line):
                    if not OPTION.match(line):
                        continue
                if english and line.startswith("Directions"):
                    current = None
                    continue
                match = OPTION.match(line)
                if match:
                    markers = list(OPTION.finditer(line)) if english else [match]
                    for index, marker in enumerate(markers):
                        option = int(marker[1]) - 1
                        end = markers[index + 1].start() if index + 1 < len(markers) else len(line)
                        options[option].append(line[marker.end():end])
                    continue
                if line:
                    (options[option] if option is not None else current["stem"]).append(line)
    return questions


def fingerprint(raw):
    # Keep punctuation and mathematical signs significant; only layout whitespace varies.
    return resolve(raw["stem"]), tuple(sorted(resolve(o) for o in raw["options"]))


def assemble(review, base, raw, key, file, complete, subject="MAIN", passages=None):
    originals = {fingerprint(q): n for n, q in base.items()}
    expected_count = 90 if subject == "MAIN" else 30
    if len(originals) != expected_count or Counter(map(fingerprint, raw.values())) != Counter(map(fingerprint, base.values())):
        raise ValueError(f"{subject} wording or options differ; inspect {file} manually.")
    questions = []
    for number, q in sorted(raw.items()):
        original_number = originals[fingerprint(q)]
        if str(original_number) not in review:
            continue
        entry = review[str(original_number)]
        original = base[original_number]
        original_options = [resolve(option) for option in original["options"]]
        current_options = [resolve(option) for option in q["options"]]
        if entry.get("optionsBySet"):
            letter = re.search(r"_Set-([A-Z])_", file)[1]
            original_options = entry["optionsBySet"]["K"]
            current_options = entry["optionsBySet"][letter]
        if len(set(original_options)) != 4 or sorted(original_options) != sorted(current_options):
            raise ValueError(f"Q{original_number}: could not map four distinct printed options.")
        permutation = [original_options.index(text) for text in current_options]
        rule = key[subject, number]["rule"]
        expected = sorted(permutation.index(option - 1) + 1 for option in entry["key"])
        if rule != {"kind": "choices", "options": expected}:
            raise ValueError(f"Official key for {file}, Q{number} differs from the reviewed answer mapping: {rule} vs {expected}.")
        bn_stem, bn_options, bn_reasons, bn_note = entry["bn"]
        en_reasons, en_note = entry["en"]
        if bn_options is None:
            bn_options = ([
                next(translation for pattern, translation in ASSERTION_CHOICES if re.search(pattern, opt, re.I))
                for opt in original_options
            ] if entry.get("assertion") else original_options)
        passage = (passages or {}).get(entry.get("passage"), {})
        questions.append({
            "number": number, "section": section(number), "language": "en",
            "text": {"stem": entry.get("stem", resolve(q["stem"])), "options": current_options,
                     **({"passage": passage["en"]} if passage else {})},
            "translation": {"stem": bn_stem, "options": [bn_options[i] for i in permutation],
                            **({"passage": passage["bn"]} if passage else {})},
            "source": {"file": file, "page": q["page"]},
            "rule": rule,
            **({"keyNote": entry["note"]} if entry.get("note") else {}),
            "explanation": {
                language: {"reasons": [reasons[i] for i in permutation], "note": note}
                for language, reasons, note in (("en", en_reasons, en_note), ("bn", bn_reasons, bn_note))
            },
        })
    if complete and len(questions) != expected_count:
        raise ValueError(f"The edition would contain only {len(questions)} reviewed questions.")
    return questions


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("review", type=Path)
    parser.add_argument("--english", type=Path, help="Also assemble the four English I versions using this editorial file.")
    parser.add_argument("--write", action="store_true", help="Write complete editions.")
    args = parser.parse_args()
    review = json.loads(args.review.read_text(encoding="utf-8"))
    english = json.loads(args.english.read_text(encoding="utf-8")) if args.english else None
    entries = json.loads((ROOT / "data" / "catalog.json").read_text(encoding="utf-8"))
    paths = {p.name: p for archive in ARCHIVES for p in (ROOT / archive).rglob("*.pdf")}
    core = sorted([p for p in entries if p["id"].startswith(BASE) and p["id"].endswith("-core")], key=lambda p: p["id"])
    if len(core) != 4:
        raise SystemExit("Expected four March re-exam core variants.")
    base = read_questions(paths[core[0]["sources"][0]["file"]])
    english_base = read_questions(paths[core[0]["sources"][0]["file"]], english=True) if english else None
    editions = {}
    for paper in core:
        source = paper["sources"][0]["file"]
        key = extract_key(paths[paper["keys"][0]["file"]])
        questions = assemble(review, base, read_questions(paths[source]), key, source, args.write)
        editions[paper["id"]] = questions
        print(f"{paper['id']}: {len(questions)} source and key matches")
        if english:
            language = assemble(english["questions"], english_base, read_questions(paths[source], english=True),
                key, source, args.write, "ENGLISH", english["passages"])
            english_id = paper["id"].removesuffix("-core") + "-english-i"
            editions[english_id] = questions + language
            print(f"{english_id}: {len(questions) + len(language)} source and key matches")
    if args.write:
        for id_, questions in editions.items():
            (ROOT / "data" / "papers" / f"{id_}.json").write_text(
                json.dumps(questions, ensure_ascii=False, indent=2) + "\n", encoding="utf-8", newline="\n")


if __name__ == "__main__":
    main()
