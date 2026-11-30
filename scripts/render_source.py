"""Render local evidence for one staged question without publishing a PDF."""

import argparse
import json
from pathlib import Path

import pymupdf

from catalog import ARCHIVES, ROOT


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("paper")
    parser.add_argument("number", type=int)
    parser.add_argument("--work", type=Path, default=ROOT / "content-work")
    parser.add_argument("--page", type=int, help="Render this PDF page from the selected question source when no candidate was found.")
    parser.add_argument("--source", type=int, default=1, help="One-based source file for an explicit page.")
    args = parser.parse_args()
    if Path(args.paper).name != args.paper:
        parser.error("Use a paper ID from the catalog.")
    draft = json.loads((args.work / f"{args.paper}.draft.json").read_text(encoding="utf-8"))
    row = next((entry for entry in draft["questions"] if entry["number"] == args.number), None)
    if not row:
        parser.error("That question is not included in this set.")
    references = row["candidateSources"]
    if args.page is not None:
        if not 1 <= args.source <= len(draft["paper"]["sources"]):
            parser.error("Choose a valid source file number.")
        references = [{"file": draft["paper"]["sources"][args.source - 1]["file"], "page": args.page}]
    if not references:
        parser.error("No page reference was detected. Specify --source and --page to render the original.")
    for i, reference in enumerate(references, 1):
        source = next((file for archive in ARCHIVES for file in (ROOT / archive).rglob(reference["file"])), None)
        if not source:
            parser.error(f"Local PDF not found: {reference['file']}")
        with pymupdf.open(source) as document:
            for j, image in enumerate(reference.get("images") or [{"page": reference["page"]}], 1):
                if not 1 <= image["page"] <= len(document):
                    parser.error(f"Invalid PDF page {image['page']}.")
                page = document[image["page"] - 1]
                clip = pymupdf.Rect(image["box"]) if "box" in image else page.rect
                output = args.work / f"{args.paper}-q{args.number}-{i}-{j}.png"
                page.get_pixmap(matrix=pymupdf.Matrix(2, 2), clip=clip).save(output)
                print(output)


if __name__ == "__main__":
    main()
