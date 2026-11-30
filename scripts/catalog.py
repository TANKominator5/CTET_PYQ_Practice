"""Inventory the CTET Paper I archives without copying the PDFs into the website."""

import argparse
import json
import re
from collections import defaultdict
from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
ARCHIVES = ("CTET_Paper-1_Bengali_PYQ", "CTET_Paper-1_Without-Bengali_PYQ")
CORE = ["cdp", "math", "evs"]
MONTHS = "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split()
CBSE = "https://ctet.nic.in/archive/"
QUESTION_ID = re.compile(r"\[Question ID = (\d+)\]\[Question Description = ([^\]]+_Q(\d+))\]")


def source(path):
    if "testbook" in path.name:
        publisher, kind, url = "Testbook", "third-party", "https://testbook.com/ctet/previous-year-papers"
    elif "adda247" in path.name:
        publisher, kind, url = "Adda247", "third-party", "https://www.adda247.com/"
    else:
        publisher, kind, url = "CBSE", "official", CBSE
    return dict(file=path.name, name=publisher, kind=kind, url=url)


def metadata(year, session, sitting, label, format_, parts, language1, language2, sources, key, partial=False, notes=None):
    omissions = []
    if not partial:
        if language1 not in ("English", "Bengali"):
            omissions.append(f"Language I ({language1})")
        if language2 != "Bengali":
            omissions.append(f"Language II ({language2})")
    return {
        "year": int(year), "session": session, "sitting": sitting, "label": label, "format": format_,
        "language1": language1, "language2": language2, "sections": parts,
        "omissions": omissions, "partial": partial, "sources": [source(p) for p in sources],
        "keys": [source(key)] if key else [], "notes": notes or [],
    }


def papers():
    groups = defaultdict(list)
    for folder in ARCHIVES:
        for file in sorted((ROOT / folder).rglob("*.pdf")):
            groups[file.name.split("_Paper-I_")[0]].append(file)
    if not groups:
        raise SystemExit("Neither source archive contains any PDFs.")
    for prefix, paths in groups.items():
        month_word, year = re.match(r"CTET_([A-Z][a-z]{2})-(\d{4})", prefix).groups()
        session = date(int(year), MONTHS.index(month_word) + 1, 1).strftime("%B %Y")
        if "_Re-exam" in prefix or any("Re-exam" in p.parent.name for p in paths):
            session += " re-exam"
        session_code = f"{year}-{MONTHS.index(month_word) + 1:02}"
        if "-CBT_" in prefix:
            import pymupdf

            match_day = date.fromisoformat(prefix.rsplit("_", 1)[1])
            sitting = match_day.isoformat()
            key = next(p for p in paths if "_Answer-Key" in p.name)
            versions = {}
            for path in sorted(paths, key=lambda p: ("_L1-English_" not in p.name, "_L1-Hindi_" not in p.name, p.name)):
                languages = re.search(r"_L1-(\w+)_L2-(\w+)_Question-Paper", path.name)
                if not languages:
                    continue
                l1, l2 = languages.groups()
                parts = CORE + (["language1"] if l1 in ("English", "Bengali") else []) + (["language2"] if l2 == "Bengali" else [])
                slug = f"{sitting}-{l1.lower()}-i-{l2.lower()}-ii"
                with pymupdf.open(path) as document:
                    ids = [
                        identifier for page in document for identifier, _, printed in QUESTION_ID.findall(page.get_text())
                        if int(printed) <= 90 or (91 <= int(printed) <= 120 and "language1" in parts)
                        or (121 <= int(printed) <= 150 and "language2" in parts)
                    ]
                signature = tuple(ids) if len(ids) == 30 * len(parts) and len(ids) == len(set(ids)) else (path.name,)
                if signature in versions:
                    version = versions[signature]
                    version["sources"].append(source(path))
                    version["notes"].append(f"The included questions also match the {l1} I / {l2} II booklet for this shift.")
                else:
                    versions[signature] = {"id": slug, **metadata(year, session, sitting, "Morning shift", "Original CBT",
                        parts, l1, l2, [path], key)}
            yield from versions.values()
            continue
        day = re.search(r"_(\d{2})-[A-Z][a-z]{2}", prefix)
        sitting = f"{session_code}-{day[1]}" if day else session_code
        sets = defaultdict(dict)
        for path in paths:
            set_match = re.search(r"_Set-([A-Z])_", path.name)
            if not set_match:
                raise ValueError(f"Unknown set: {path}")
            kind = next(kind for kind in ("Main-Test-Booklet", "Bengali-Language-Supplement", "Answer-Key") if f"_{kind}_" in path.name)
            sets[set_match[1]][kind] = path
        for letter, files in sets.items():
            main = files.get("Main-Test-Booklet")
            bengali = files.get("Bengali-Language-Supplement")
            key = files.get("Answer-Key")
            base = f"{sitting}-set-{letter.lower()}"
            label = f"Set {letter}"
            def entry(tail, parts, l1, l2, sources, partial=False, notes=None):
                return {"id": f"{base}-{tail}", **metadata(year, session, sitting, label, "Printed booklet",
                    parts, l1, l2, sources, key, partial, notes)}
            if main and bengali:
                yield entry("english-i-bengali-ii", CORE + ["language1", "language2"], "English", "Bengali", [main, bengali])
                yield entry("bengali-i", CORE + ["language1"], "Bengali", "English", [main, bengali])
            elif main:
                yield entry("english-i", CORE + ["language1"], "English", "Hindi", [main])
                yield entry("core", CORE, "Hindi", "English", [main])
            elif bengali:
                note = ["Only the Bengali supplement is verified for this set. Candidates originally selected one Bengali section."]
                yield entry("bengali-i", ["language1"], "Bengali", None, [bengali], True, note)
                yield entry("bengali-ii", ["language2"], None, "Bengali", [bengali], True, note)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--write", action="store_true", help="Update data/catalog.json.")
    options = parser.parse_args()
    entries = sorted(papers(), key=lambda p: (p["sitting"], p["id"]), reverse=True)
    if len({p["id"] for p in entries}) != len(entries):
        raise SystemExit("Duplicate paper IDs found in the archive.")
    content = json.dumps(entries, indent=2, ensure_ascii=False) + "\n"
    if options.write:
        (ROOT / "data" / "catalog.json").write_text(content, encoding="utf-8", newline="\n")
    else:
        print(content, end="")


if __name__ == "__main__":
    main()
