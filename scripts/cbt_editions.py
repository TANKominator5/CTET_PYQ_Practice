"""Stage CBT evidence and assemble reviewed variants with matching rasters and keys."""

import argparse
import json
import os
import shutil
from functools import lru_cache
from itertools import groupby
from pathlib import Path

import pymupdf

from catalog import ARCHIVES, ROOT

WORK = ROOT / "content-work"
PARTS = ("cdp", "math", "evs", "language1", "language2")


def load(paper_id):
    if Path(paper_id).name != paper_id:
        raise ValueError(f"Use a catalog ID, not a file path: {paper_id}")
    path = WORK / f"{paper_id}.draft.json"
    data = json.loads(path.read_text(encoding="utf-8"))
    if data["paper"]["id"] != paper_id or data["paper"]["format"] != "Original CBT":
        raise ValueError(f"{paper_id}: expected an original CBT edition")
    return data


def inspect(row, paths, images):
    sources = row["candidateSources"]
    if len(sources) != 1 or not sources[0].get("images"):
        raise ValueError(f"Q{row['number']}: missing or multiple source references")
    source = sources[0]
    digests = (images(paths[source["file"]], region["page"])[tuple(region["box"])] for region in source["images"])
    return (
        row["section"],
        row["language"],
        source["id"],
        tuple(digest for digest, _ in groupby(digests)),
        row["key"],
    )


def source_images(document, regions):
    for region in regions:
        page = document[region["page"] - 1]
        matched = next((image for image in page.get_image_info(hashes=True, xrefs=True)
                        if [round(v, 2) for v in image["bbox"]] == region["box"]), None)
        if matched and matched["xref"]:
            yield matched["digest"], pymupdf.Pixmap(document, matched["xref"])
        else:
            rendered = page.get_pixmap(matrix=pymupdf.Matrix(2, 2), clip=pymupdf.Rect(region["box"]), alpha=False)
            yield rendered.digest, rendered


def source_reference(row):
    return {name: row["candidateSources"][0][name] for name in ("file", "page", "id")}


def stage(rows, paths, scratch):
    books = {}
    try:
        for part in PARTS:
            subset = [row for row in rows if row["section"] == part]
            if not subset:
                continue
            folder = scratch / part
            folder.mkdir(parents=True, exist_ok=True)
            shutil.copy(ROOT / "lib" / "content-types.ts", folder / "content-types.ts")
            evidence = []
            for row in subset:
                number = row["number"]
                source = row["candidateSources"][0]
                filename = source["file"]
                if filename not in books:
                    books[filename] = pymupdf.open(paths[filename])
                file = books[filename]
                # CBT PDFs can display the same full image in clipped portions on
                # successive pages. Recover the embedded raster once per question.
                crops = [next(group)[1] for _, group in groupby(source_images(file, source["images"]), key=lambda pair: pair[0])]
                with pymupdf.open() as layout:
                    page = layout.new_page(width=max(c.width for c in crops), height=sum(c.height for c in crops) + 12 * (len(crops) - 1))
                    y = 0
                    for crop in crops:
                        page.insert_image(pymupdf.Rect(0, y, crop.width, y + crop.height), pixmap=crop)
                        y += crop.height + 12
                    file_name = f"q{number:03d}.jpg"
                    page.get_pixmap().save(folder / file_name, jpg_quality=91)
                evidence.append({
                    "number": number, "section": part, "language": row["language"],
                    "source": source_reference(row),
                    "scoring": row["key"]["rule"] if row["key"] else None,
                    "officialCode": row["key"]["code"] if row["key"] else None,
                    "image": file_name,
                })
            (folder / "evidence.json").write_text(json.dumps(evidence, ensure_ascii=False, indent=2), encoding="utf-8")
    finally:
        for book in books.values():
            book.close()
    print(scratch)


def scoring_overrides(path, rows):
    """Accept documented editorial decisions only for unresolved key rows."""
    if path is None:
        return {}
    decisions = {}
    by_number = {row["number"]: row for row in rows}
    for decision in json.loads(path.read_text(encoding="utf-8-sig")):
        number = decision["number"]
        row = by_number[number]
        key = row["key"] or {"rule": None, "code": None}
        if (number in decisions or key["rule"] is not None or key["code"] != decision["officialCode"]
                or decision["source"] != source_reference(row) or not decision["keyNote"].strip()):
            raise ValueError(f"Q{number}: scoring review does not match an unresolved source/key row")
        rule = decision["rule"]
        if rule["kind"] == "choices":
            solver = decision["solvedBy"]
            if not solver["model"].strip() or not solver["effort"].strip():
                raise ValueError(f"Q{number}: independently solved answers require model and effort")
        elif rule["kind"] != "unscored":
            raise ValueError(f"Q{number}: a bonus requires an official scoring legend")
        decisions[number] = {field: decision[field] for field in ("rule", "keyNote", "solvedBy") if field in decision}
    return decisions


def build_review(paper_id, rows, comparison_id, comparison, review_dir, scoring_review):
    decisions = scoring_overrides(scoring_review, rows)
    questions = []
    for part in PARTS:
        expected = [row for row in rows if row["section"] == part]
        if not expected:
            continue
        prepared = json.loads((review_dir / part / "reviewed.json").read_text(encoding="utf-8-sig"))
        if [row["number"] for row in expected] != [question["number"] for question in prepared]:
            raise ValueError(f"{part}: expected all numbers in order")
        for row, question in zip(expected, prepared):
            number = row["number"]
            if (question["source"] != source_reference(row) or question["section"] != part
                    or question["language"] != row["language"]):
                raise ValueError(f"{part} Q{number}: reviewed provenance does not match the source")
            question.pop("solvedBy", None)
            if number in decisions:
                questions.append({**question, **decisions[number]})
                continue
            rule = row["key"]["rule"] if row["key"] else None
            if not rule or question["rule"] != rule:
                raise ValueError(f"{part} Q{number}: expected a verified official rule or a scoring review")
            questions.append(question)
    result = {paper_id: questions}
    if comparison_id:
        by_number = {q["number"]: q for q in questions}
        result[comparison_id] = [
            {**by_number[row["number"]], "source": source_reference(row)} for row in comparison
        ]
    for target, edition in result.items():
        (WORK / f"{target}.reviewed.json").write_text(
            json.dumps(edition, ensure_ascii=False, indent=2) + "\n", encoding="utf-8", newline="\n"
        )


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("paper_id")
    parser.add_argument("--compare", help="Compare all shared question rasters and final scoring.")
    parser.add_argument("--output", type=Path, help="Directory for the native evidence and metadata.")
    parser.add_argument("--compare-only", action="store_true")
    parser.add_argument("--review-dir", type=Path, help="Assemble completed editorial drafts into reviewed arrays.")
    parser.add_argument("--scoring-review", type=Path, help="Reviewed decisions for unresolved answer-key rows.")
    args = parser.parse_args()
    if args.scoring_review and not args.review_dir:
        parser.error("--scoring-review requires --review-dir")
    paths = {path.name: path for folder in ARCHIVES for path in (ROOT / folder).rglob("*.pdf")}
    base = load(args.paper_id)
    rows = base["questions"]

    @lru_cache(maxsize=None)
    def images(path, page):
        with pymupdf.open(path) as book:
            return {
                tuple(round(x, 2) for x in image["bbox"]): image["digest"].hex()
                for image in book[page - 1].get_image_info(hashes=True)
            }

    references = {row["number"]: inspect(row, paths, images) for row in rows}
    target = []
    differences = []
    if args.compare:
        comparison = load(args.compare)
        if base["paper"]["sitting"] != comparison["paper"]["sitting"]:
            raise ValueError("Only compare variants from the same sitting.")
        target = comparison["questions"]
        for row in target:
            n = row["number"]
            if n not in references or inspect(row, paths, images) != references[n]:
                differences.append(n)
        print(f"{args.compare}: {len(target)} question locations; source image, internal ID, or scoring differences {differences}")
    if differences and (args.review_dir or args.compare_only):
        raise ValueError("The comparison edition contains distinct questions that require separate review.")
    if args.review_dir:
        build_review(args.paper_id, rows, args.compare, target, args.review_dir, args.scoring_review)
    elif not args.compare_only:
        scratch = args.output or Path(os.environ["LOCALAPPDATA"]) / "Temp" / "opencode" / f"{args.paper_id}-review"
        stage(rows, paths, scratch)


if __name__ == "__main__":
    main()
