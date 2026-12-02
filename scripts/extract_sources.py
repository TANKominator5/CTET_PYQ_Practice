"""Extract dated answer-key rows and question page references for editorial review."""

import argparse
import json
import re
from pathlib import Path

import pymupdf

from catalog import QUESTION_ID, ROOT, local_pdfs

ACCEPTED = dict(zip("ABCDEFZ", [[1, 2], [1, 3], [1, 4], [2, 3], [2, 4], [3, 4], [1, 2, 3, 4]]))
CBT_ROW = re.compile(r"^0*(\d{1,3})\s*\n\s*([1-49](?:\s*,\s*[1-4])*)\s*\n\s*([A-Z][A-Z /-]+)$", re.M)
PRINTED_ROW = re.compile(r"\|\s*(\d{1,3})\s+([A-Z0-9,*& /-]+?)\s*(?=\|)")
PRINTED_QUESTION = re.compile(r"^\s*(\d{1,3})\.\s*", re.M)
AWARD_ALL = re.compile(
    r"\b(?:Answer\s+key\s+9\s+means\s+marks\s+awarded\s+to\s+all\s+the\s+candidates"
    r"|9\s+IN\s+ANS\s+ONE\s+MARK\s+TO\s+ALL)\b", re.I
)


def score(code, legend, award_all=False):
    if code == "9" and award_all:
        return {"kind": "bonus"}
    if code in ACCEPTED and legend:
        return {"kind": "choices", "options": ACCEPTED[code]}
    if re.fullmatch(r"[1-4](?:\s*[,/&]\s*[1-4])*", code):
        return {"kind": "choices", "options": sorted(set(map(int, re.findall("[1-4]", code))))}
    return None


def extract_key(path):
    entries = {}
    with pymupdf.open(path) as document:
        pages = [page.get_text() for page in document]
        award_all = any(AWARD_ALL.search(page) for page in pages)
        if "-CBT_" in path.name:
            for page_no, page in enumerate(pages, 1):
                for number, code, subject in CBT_ROW.findall(page):
                    entries[subject.strip(), int(number)] = dict(code=code, rule=score(code, False, award_all), page=page_no)
        else:
            for page_no, page in enumerate(pages, 1):
                match = re.search(r"\b(?:MAIN|ENGLISH|HINDI|BENGALI|BANGLA)\b", page, re.I)
                if not match:
                    continue
                subject = match.group().upper().replace("BANGLA", "BENGALI")
                legend = bool(re.search(r"\bA\s*=\s*1\s*,\s*2\b", page))
                for number, code in PRINTED_ROW.findall(page):
                    entries[subject, int(number)] = dict(code=code, rule=score(code, legend, award_all), page=page_no)
    return entries


def question_locations(path):
    locations = {}
    image_clips = []
    with pymupdf.open(path) as document:
        for page_no, page in enumerate(document, 1):
            if "-CBT_" in path.name:
                markers = [(block[1], "id", match)
                    for block in page.get_text("blocks") if block[6] == 0
                    for match in QUESTION_ID.findall(block[4])]
                images = [(info["bbox"][1], "image", [round(value, 2) for value in info["bbox"]])
                    for info in page.get_image_info() if info["bbox"][3] - info["bbox"][1] > 10]
                for _, kind, value in sorted(markers + images, key=lambda item: item[0]):
                    if kind == "image":
                        image_clips.append(dict(page=page_no, box=value))
                        continue
                    identifier, _, number = value
                    locations.setdefault(int(number), []).append(dict(file=path.name,
                        page=image_clips[0]["page"] if image_clips else page_no, id=identifier,
                        metadataPage=page_no, images=image_clips))
                    image_clips = []
            else:
                for number in set(PRINTED_QUESTION.findall(page.get_text())):
                    number = int(number)
                    if 1 <= number <= 150:
                        locations.setdefault(number, []).append(dict(file=path.name, page=page_no))
    return locations


def write_printed_text(path, destination):
    """Stage text selectively; preserve font names where embedded text needs OCR."""
    pages = []
    with pymupdf.open(path) as document:
        for number, page in enumerate(document, 1):
            spans = [
                {"font": span["font"], "text": span["text"]}
                for block in page.get_text("dict", flags=pymupdf.TEXTFLAGS_TEXT)["blocks"]
                for line in block.get("lines", [])
                for span in line["spans"] if span["text"].strip()
            ]
            pages.append({"page": number, "scanned": not spans, "spans": spans})
    destination.write_text(json.dumps(pages, ensure_ascii=False) + "\n", encoding="utf-8")


def section(number):
    return ("cdp", "math", "evs", "language1", "language2")[(number - 1) // 30]


def draft(paper, keys, locations):
    is_cbt = paper["format"] == "Original CBT"
    subject_by_section = {
        "cdp": "CDP" if is_cbt else "MAIN",
        "math": "MATHS" if is_cbt else "MAIN",
        "evs": "EVS" if is_cbt else "MAIN",
        "language1": (paper["language1"] or "").upper(),
        "language2": (paper["language2"] or "").upper(),
    }
    questions = []
    for number in range(1, 151):
        part = section(number)
        if part not in paper["sections"]:
            continue
        subject = subject_by_section[part]
        sources = locations.get(number, [])
        if not is_cbt:
            sources = [source for source in sources if ("_Bengali-Language-Supplement_" in source["file"]) == (subject == "BENGALI")]
        questions.append(dict(number=number, section=part, language="bn" if subject == "BENGALI" else "en",
            candidateSources=sources, key=keys.get((subject, number))))
    return questions


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--paper", help="Limit extraction to a paper ID; otherwise process the whole catalog.")
    parser.add_argument("--output", type=Path, default=ROOT / "content-work")
    parser.add_argument("--printed-text", action="store_true", help="Also stage embedded text from printed booklet pages, with font names.")
    args = parser.parse_args()
    papers = json.loads((ROOT / "data" / "catalog.json").read_text(encoding="utf-8"))
    if args.paper:
        papers = [paper for paper in papers if paper["id"] == args.paper]
    if not papers:
        raise SystemExit("No catalog entries match.")
    if args.output.resolve().is_relative_to(ROOT / "data"):
        raise SystemExit("Write drafts outside the published data directory.")
    paths = local_pdfs()
    key_cache = {}
    location_cache = {}
    args.output.mkdir(parents=True, exist_ok=True)
    if args.printed_text:
        (args.output / "text").mkdir(exist_ok=True)
    stats = [0, 0, 0]
    for paper in papers:
        key_file = next((key["file"] for key in paper["keys"] if key["kind"] == "official"), None)
        keys = {}
        if key_file:
            if key_file not in key_cache:
                key_cache[key_file] = extract_key(paths[key_file])
            keys = key_cache[key_file]
        locations = {}
        for source in paper["sources"][:1] if paper["format"] == "Original CBT" else paper["sources"]:
            file = source["file"]
            if file not in paths:
                if source["kind"] != "official":
                    print(f"Missing local third-party booklet: {file}")
                    continue
                raise FileNotFoundError(file)
            if file not in location_cache:
                location_cache[file] = question_locations(paths[file])
                if args.printed_text and paper["format"] == "Printed booklet":
                    write_printed_text(paths[file], args.output / "text" / f"{Path(file).stem}.json")
            for number, found in location_cache[file].items():
                locations.setdefault(number, []).extend(found)
        rows = draft(paper, keys, locations)
        stats[0] += len(rows)
        stats[1] += sum(row["key"] is not None for row in rows)
        stats[2] += sum(row["key"] is not None and row["key"]["rule"] is None for row in rows)
        (args.output / f'{paper["id"]}.draft.json').write_text(
            json.dumps(dict(paper=paper, questions=rows), indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"Staged {stats[0]} question slots across {len(papers)} variants; {stats[1]} matched key rows, {stats[2]} matched rows need code review.")


if __name__ == "__main__":
    main()
