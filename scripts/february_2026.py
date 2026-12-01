"""Match and assemble reordered CTET print booklets."""

import argparse
import hashlib
import json
import re
from collections import defaultdict

import pymupdf

from catalog import ARCHIVES, ROOT
from extract_sources import extract_key, section

NUMBER = re.compile(r"^(\d{1,3})\.")
OPTION = re.compile(r"^\(([1-4])\)")
HINDI_FONT = re.compile(r"chanakya|shree.dev|yogesh", re.I)
FURNITURE = re.compile(
    r"^(?:P-I\s+!(?:FSC|SED|JSS|SAS)-|Bengali-I$|(?:FSC-26|SED-24|JSS-24|SAS-24)-I|CEF[–-]26|"
    r"04[–-]I\s*\(Ben\s*gali\)|-\s*o\s*[0O]\s*o\s*-$|\[ P\.T\.O\.|SPACE FOR ROUGH WORK)"
)
PRINT_2024_OPTION_COLUMNS = (184.2, 240.8, 269.2, 297.6, 325.9, 411, 439.3)
SITTINGS = {
    "07": ("2026-02-07", "STUV", "feb2026"),
    "08": ("2026-02-08", "BCDE", "feb2026"),
    "dec24": ("2024-12", "HIJK", "dec2024"),
    "jul24": ("2024-07", "ABCD", "jul2024"),
    "jan24": ("2024-01", "IJKL", "jan2024"),
    "aug23": ("2023-08", "ABCD", "aug2023"),
}
PRINT_2024 = ("dec24", "jul24", "jan24")
ENGLISH_CHOICE_REFERENCES = {("jul24", 99), ("jan24", 102)}
VARIANTS = {
    "english-i-bengali-ii": ("main", "english", "bengali-ii"),
    "bengali-i": ("main", "bengali-i"),
}


def normalize(parts):
    # The same typesetting may produce different discretionary spaces and ligatures.
    value = "".join(parts).replace("\u00ad", "").replace("\u200b", "")
    return re.sub(r"\s+", "", value)


def page_lines(page):
    for block in page.get_text("dict", flags=pymupdf.TEXTFLAGS_TEXT)["blocks"]:
        for line in block.get("lines", []):
            spans = [span for span in line["spans"] if span["text"].strip()]
            if spans:
                yield spans


def printed_lines(page, day):
    for spans in page_lines(page):
        start = 0
        if day in PRINT_2024:
            for index, span in enumerate(spans[1:], start=1):
                if (OPTION.fullmatch(span["text"].strip())
                        and any(abs(span["origin"][0] - x) < 2 for x in PRINT_2024_OPTION_COLUMNS)):
                    yield spans[start:index]
                    start = index
        yield spans[start:]


def profile(day, part):
    if day == "aug23":
        return {
            "main": (range(2, 27), range(1, 91)),
            "english": (range(28, 32), range(91, 121)),
            "bengali-i": (range(4, 10), range(91, 121)),
            "bengali-ii": (range(11, 17), range(121, 151)),
        }[part]
    if day in PRINT_2024:
        return {
            "main": (range(2, 30), range(1, 91)),
            "english": (range(30, 35), range(91, 121)),
            "bengali-i": (range(4, 10), range(91, 121)),
            "bengali-ii": (range(11, 18), range(121, 151)),
        }[part]
    if part == "main":
        return range(2, 30 if day == "07" else 29), range(1, 91)
    if part == "english":
        return range(30 if day == "07" else 29, 34), range(91, 121)
    if part == "bengali-i":
        return (range(4, 8) if day == "07" else range(4, 10)), range(91, 121)
    return (range(9, 14) if day == "07" else range(11, 18)), range(121, 151)


def august_lines(path, pages, part):
    with pymupdf.open(path) as document:
        for page_number in pages:
            page = document[page_number - 1]
            lines = list(page_lines(page))
            for left in ((True,) if part == "main" else (True, False)):
                for spans in lines:
                    x, y = spans[0]["origin"]
                    if (x < 255) != left or not 45 <= y <= page.rect.height - 17:
                        continue
                    text = "".join(span["text"] for span in spans).strip()
                    if text.startswith(("SPACE FOR ROUGH WORK", "P.T.O.")):
                        continue
                    at_margin = 12 <= x <= 18 if left else 261 <= x <= 269
                    yield page_number, at_margin, text


def read_august_printed(path, part, pages, numbers):
    questions = {}
    current, option = None, None
    for page_number, at_margin, text in august_lines(path, pages, part):
        if re.match(r"^PART\s+[IVX]+\b", text) or (
            at_margin and text.startswith(("Directions :", "[>ìƒ¢Å :"))
        ):
            current, option = None, None
        number = NUMBER.match(text)
        if at_margin and number and int(number[1]) == numbers.start + len(questions):
            n = int(number[1])
            if n not in numbers:
                break
            current = {"page": page_number, "stem": [], "options": [[], [], [], []]}
            questions[n], option = current, None
            text = text[number.end():].strip()
        if not current or not text:
            continue
        if marker := OPTION.match(text):
            option = int(marker[1]) - 1
            text = text[marker.end():].strip()
        if option is None:
            current["stem"].append(text)
        else:
            current["options"][option].append(text)
    return questions


def read_printed(path, day, part):
    pages, numbers = profile(day, part)
    if day == "aug23":
        return read_august_printed(path, part, pages, numbers)
    questions = {}
    current = None
    option = None
    collecting = False
    shared_choices = False
    with pymupdf.open(path) as document:
        for page_number in pages:
            page = document[page_number - 1]
            for spans in printed_lines(page, day):
                first = spans[0]
                x, y = first["origin"]
                text = "".join(span["text"] for span in spans).strip()
                if (y < 70 or y > page.rect.height - 48 or FURNITURE.match(text)
                        or text == "# # #" or (text == str(page_number) and y > 740)
                        or (day in PRINT_2024 and text in SITTINGS[day][1] and y > 740)):
                    continue
                number = NUMBER.match(text)
                if number and int(number[1]) in numbers and 35 <= x <= 70:
                    n = int(number[1])
                    if n != numbers.start + len(questions):
                        continue
                    current = {"page": page_number, "stem": [], "options": [[], [], [], []]}
                    questions[n] = current
                    collecting = True
                    shared_choices = False
                    option = None
                    text = text[number.end():].strip()
                if not collecting or not current or not text:
                    continue
                if part == "main" and any(HINDI_FONT.search(span["font"]) for span in spans):
                    shared_choices = not any(current["options"]) and (
                        ((day == "08" or day in PRINT_2024) and n in range(31, 61))
                        or (day == "dec24" and current["stem"]
                            and current["stem"][0].startswith("A person boarded an express train"))
                    )
                    collecting = shared_choices
                    continue
                if part != "main" and x < 54 and (
                    re.match(r"^(?:Direction|Read the (?:passage|extract|poem))", text, re.I)
                    or text.startswith(("øÚÀ\uf8ff«˙", "øÚÀ\uf8ff√«˙", "[>ìƒ¢Å"))
                ):
                    collecting = False
                    continue
                marker = OPTION.match(text)
                if marker:
                    boundaries = [(0, marker)]
                    offset = len(spans[0]["text"].lstrip())
                    for before, span in zip(spans, spans[1:]):
                        extra = OPTION.match(span["text"])
                        separate_column = span["bbox"][0] - before["bbox"][2] > 9
                        if day == "07" and part == "bengali-i":
                            separate_column |= any(abs(span["origin"][0] - column) < 1 for column in (201.8, 320.8, 439.9))
                        if extra and separate_column:
                            boundaries.append((offset, extra))
                        offset += len(span["text"])
                    for i, (start, token) in enumerate(boundaries):
                        option = int(token[1]) - 1
                        if current["options"][option]:
                            if part == "main":
                                collecting = False
                            break
                        end = boundaries[i + 1][0] if i + 1 < len(boundaries) else len(text)
                        current["options"][option].append(text[start + token.end():end])
                elif option is None and not shared_choices:
                    current["stem"].append(text)
                elif option is not None:
                    current["options"][option].append(text)
    return questions


def signature(item):
    return normalize(item["stem"]), tuple(sorted(normalize(option) for option in item["options"]))


def option_order(reference, destination):
    before = [normalize(o) for o in reference["options"]]
    after = [normalize(o) for o in destination["options"]]
    if all(before) and len(set(before)) == 4 and sorted(before) == sorted(after):
        return [before.index(option) + 1 for option in after]
    return None


def candidates(reference, destination):
    signatures = defaultdict(list)
    for number, item in reference.items():
        signatures[signature(item)].append(number)
    matches = {}
    for number, question in destination.items():
        possible = signatures[signature(question)]
        if len(possible) == 1:
            original = possible[0]
            order = option_order(reference[original], question)
            if order:
                matches[number] = (original, order)
    return matches


def read_passages(path, day, part):
    """Associate each language question with the passage named in its directions."""
    pages, numbers = profile(day, part)
    if day == "aug23":
        return read_august_passages(path, part, pages, numbers)
    passages = {}
    passage = None
    with pymupdf.open(path) as document:
        for page_number in pages:
            page = document[page_number - 1]
            for spans in page_lines(page):
                x, y = spans[0]["origin"]
                text = "".join(span["text"] for span in spans).strip()
                if (y < 70 or y > page.rect.height - 48 or FURNITURE.match(text)
                        or (text == str(page_number) and y > 740)
                        or (day in PRINT_2024 and text in SITTINGS[day][1] and y > 740)):
                    continue
                english_direction = text.lower().startswith(("read the passage", "read the extract", "read the poem"))
                bengali_direction = text.startswith("[>ìƒ¢Å") or (
                    text.startswith(("øÚÀ\uf8ff«˙", "øÚÀ\uf8ff√«˙"))
                    and any(value in text for value in ("·\uf8ff…±—˙", "·\uf8ff√…±—˙", "ﬂ¬ø¬ıÓ¬±", "ﬂ¡ø¬ıÓ¬±")))
                if x < 54 and (english_direction or bengali_direction):
                    limits = [int(n) for n in re.findall(r"\d{2,3}", text) if int(n) in numbers]
                    if len(limits) != 2 or limits[0] > limits[1]:
                        raise ValueError(f"{path.name} p{page_number}: unreadable {part} passage directions")
                    passage = tuple(limits)
                    if passage in passages:
                        raise ValueError(f"{path.name}: repeated {part} passage for {passage}")
                    passages[passage] = []
                elif 35 <= x <= 70 and (number := NUMBER.match(text)) and int(number[1]) in numbers:
                    passage = None
                elif passage:
                    passages[passage].append(text)
    if len(passages) != 2 or not all(passages.values()):
        raise ValueError(f"{path.name}: expected two complete {part} passages")
    return {n: normalize(lines) for (start, end), lines in passages.items() for n in range(start, end + 1)}


def read_august_passages(path, part, pages, numbers):
    passages = {}
    active = None
    lines = iter(august_lines(path, pages, part))
    for page_number, at_margin, text in lines:
        if not at_margin:
            if active is not None:
                passages[active].append(text)
            continue
        begins_passage = text.startswith("Directions : Read the") or (
            text.startswith("[>ìƒ¢Å :") and any(mark in text for mark in ("Kƒ¸à}Å[i¡", "A¡[¤t¡à[i¡"))
        )
        if begins_passage:
            direction = " ".join((text, next(lines)[2], next(lines)[2]))
            limits = re.search(r"(\d{2,3})\s+(?:to|ì=ìA¡)\s+(\d{2,3})", direction)
            if not limits:
                raise ValueError(f"{path.name} p{page_number}: unreadable {part} passage directions")
            active = tuple(map(int, limits.groups()))
            if active in passages or active[0] not in numbers or active[1] not in numbers or active[0] > active[1]:
                raise ValueError(f"{path.name} p{page_number}: invalid {part} passage range {active}")
            passages[active] = []
        elif (number := NUMBER.match(text)) and int(number[1]) in numbers:
            active = None
        elif active is not None:
            passages[active].append(text)
    if len(passages) != 2 or not all(passages.values()):
        raise ValueError(f"{path.name}: expected two complete {part} passages")
    return {n: normalize(parts) for (start, end), parts in passages.items() for n in range(start, end + 1)}


def same_passage(actual, expected, day, letter, part):
    if actual == expected:
        return True
    if (day, letter, part) != ("aug23", "D", "bengali-ii") or not actual or not expected:
        return False
    # Set D's proverb passage on p.16 drops a visible sentence from the PDF
    # text layer. The printed text matches Set A p.11; allow only this checked pair.
    return (
        hashlib.sha256(actual.encode("utf-8")).hexdigest()
        == "a7cb8a89015ba1eefcc3de5a9b71b05cf3344b5728d4ff06a38bdc9ebac19b4f"
        and hashlib.sha256(expected.encode("utf-8")).hexdigest()
        == "41edc66c145a6990cd0d6e17edc5a6a7fd2d4a7ae93908e9185ccf57140f5f31"
    )


def reordered_wording(wording, order, renumber_references):
    options = [wording["options"][index - 1] for index in order]
    if renumber_references:
        # These reading items have a choice of the form “both (1) and (2)”.
        # These are option positions in the target booklet, not statement labels.
        def renumber(match):
            digit = match[1]
            position = order.index(int(digit)) + 1
            digits = "০১২৩৪" if digit in "১২৩৪" else "01234"
            return f"({digits[position]})"

        options = [re.sub(r"\(([1-4১-৪])\)", renumber, option) for option in options]
    return {**wording, "options": options}


def assemble(parts, mappings, overrides, target, base_letter, files, source, key):
    questions = []
    for part in parts:
        part_mapping = {**mappings[part], **overrides.get(target, {}).get(part, {})}
        filename = files[part]
        reviewed = source[part]
        if target == base_letter:
            if any(q["source"]["file"] != filename for q in reviewed.values()):
                raise ValueError(f"{target} {part}: the reviewed source is not the original booklet.")
            part_mapping = {number: (number, [1, 2, 3, 4], q["source"]["page"]) for number, q in reviewed.items()}
        expected_numbers = set(profile(files["day"], part)[1])
        if set(part_mapping) != expected_numbers or {match[0] for match in part_mapping.values()} != set(reviewed) or set(reviewed) != expected_numbers:
            raise ValueError(f"Missing or repeated questions for {target} {part}: {sorted(expected_numbers - (set(part_mapping) & set(reviewed)))}")
        for number, (original, order, page) in sorted(part_mapping.items()):
            if sorted(order) != [1, 2, 3, 4]:
                raise ValueError(f"{target} Q{number}: invalid option permutation {order}")
            q = reviewed[original]
            if q.get("figure") and target != base_letter and number not in overrides.get(target, {}).get(part, {}):
                raise ValueError(f"{target} {part} Q{number}: the figure needs manual comparison.")
            subject = "MAIN" if part == "main" else "ENGLISH" if part == "english" else "BENGALI"
            entry = key[subject, number]
            rule = entry["rule"]
            base_rule = q["rule"]
            if base_rule["kind"] == "choices":
                accepted = [i for i, j in enumerate(order, start=1) if j in base_rule["options"]]
                if rule != {"kind": "choices", "options": accepted}:
                    raise ValueError(f"{target} {part} Q{number} matches base Q{original} but not the answer key ({rule} vs {accepted}).")
            elif target != base_letter or rule is not None or base_rule["kind"] not in ("bonus", "unscored"):
                raise ValueError(f"{target} {part} Q{number}: unresolved key needs an explicit review.")
            translated = q.get("translation")
            reasons = q["explanation"]
            renumber_references = part == "english" and (files["day"], original) in ENGLISH_CHOICE_REFERENCES
            questions.append({
                **q, "number": number, "section": section(number), "source": {"file": filename, "page": page},
                "rule": rule or base_rule,
                "text": reordered_wording(q["text"], order, renumber_references),
                **({"translation": reordered_wording(translated, order, renumber_references)} if translated else {}),
                "explanation": {language: {**details, "reasons": [details["reasons"][j - 1] for j in order]} for language, details in reasons.items()},
            })
    return questions


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("day", choices=SITTINGS)
    parser.add_argument("--write", action="store_true", help="Assemble complete reviewed editions.")
    parser.add_argument("--set", help="Only assemble the specified set.")
    parser.add_argument("--variant", choices=VARIANTS, help="Select the edition to assemble when writing.")
    args = parser.parse_args()
    sitting, letters, work_prefix = SITTINGS[args.day]
    base_letter = letters[0]
    if args.set and args.set not in tuple(letters):
        parser.error("That set letter does not match the exam date.")
    if args.write and not args.variant:
        parser.error("--write requires --variant.")
    selected_sets = args.set or letters
    archive = {path.name: path for folder in ARCHIVES for path in (ROOT / folder).rglob("*.pdf")}
    lookup = json.loads((ROOT / "data" / "catalog.json").read_text(encoding="utf-8"))
    lookup = {paper["id"]: paper for paper in lookup}
    prefix = f"{sitting}-set-"
    all_parts = VARIANTS[args.variant] if args.variant else ("main", "english", "bengali-i", "bengali-ii")
    files, questions = {}, {}
    for letter in letters:
        paper = lookup[f"{prefix}{letter.lower()}-english-i-bengali-ii"]
        main_file = next(src["file"] for src in paper["sources"] if "Main-Test-Booklet" in src["file"])
        bengali_file = next(src["file"] for src in paper["sources"] if "Bengali-Language-Supplement" in src["file"])
        files[letter] = {"main": main_file, "english": main_file, "bengali-i": bengali_file, "bengali-ii": bengali_file,
                         "key": paper["keys"][0]["file"], "day": args.day}
        questions[letter] = {part: read_printed(archive[files[letter][part]], args.day, part) for part in all_parts}
    root = ROOT / "content-work"
    root.mkdir(exist_ok=True)
    review = {}
    override_name = f"{work_prefix}-{args.day}-matches.json" if work_prefix == "feb2026" else f"{work_prefix}-matches.json"
    override_path = ROOT / "data" / "editorial" / override_name
    overrides = json.loads(override_path.read_text(encoding="utf-8")) if override_path.exists() else {}
    overrides = {letter: {part: {int(n): value for n, value in rows.items()} for part, rows in parts.items()}
                 for letter, parts in overrides.items()}
    if args.write:
        reference_path = ROOT / "data" / "papers" / f"{prefix}{base_letter.lower()}-{args.variant}.json"
        if not reference_path.exists():
            reference_path = root / f"{work_prefix}-{base_letter.lower()}-{args.variant}.reviewed.json"
        rows = json.loads(reference_path.read_text(encoding="utf-8-sig"))
        for part in all_parts:
            numbers = profile(args.day, part)[1]
            review[part] = {q["number"]: q for q in rows if q["number"] in numbers}
        if len(rows) != sum(len(part) for part in review.values()):
            raise ValueError(f"{reference_path.name}: duplicate or out-of-range question numbers.")
    results = {}
    for letter in selected_sets:
        mapped = {}
        for part in all_parts:
            source, destination = questions[base_letter][part], questions[letter][part]
            found = candidates(source, destination)
            mapped[part] = {number: (match[0], match[1], destination[number]["page"]) for number, match in found.items()}
            manual = overrides.get(letter, {}).get(part, {})
            if any(number not in destination or page != destination[number]["page"] for number, (_, _, page) in manual.items()):
                raise ValueError(f"{letter} {part}: a manual match points to the wrong PDF page.")
            remaining = sorted(set(profile(args.day, part)[1]) - set(found) - set(manual))
            print(f"{letter} {part}: extracted {len(destination)}, exact matches {len(found)}, "
                  f"manual matches {len(manual)}, to verify {remaining}")
        if not args.write:
            out = root / f"{work_prefix}-{letter.lower()}-matching.json"
            out.write_text(json.dumps({"extracted": questions[letter], "matches": mapped},
                ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
            continue
        key = extract_key(archive[files[letter]["key"]])
        for part in all_parts[1:]:
            base_passages = read_passages(archive[files[base_letter][part]], args.day, part)
            reviewed_passages = {n for n, q in review[part].items() if q["text"].get("passage")}
            if set(base_passages) != reviewed_passages:
                raise ValueError(f"Set {base_letter}: {part} passage links do not match the booklet.")
            if letter != base_letter:
                target_passages = read_passages(archive[files[letter][part]], args.day, part)
                for number, (original, _, _) in {**mapped[part], **overrides.get(letter, {}).get(part, {})}.items():
                    if not same_passage(target_passages.get(number), base_passages.get(original), args.day, letter, part):
                        raise ValueError(f"{letter} {part} Q{number}: passage wording or association differs.")
        if letter == base_letter:
            for part, examples in review.items():
                if any(q["source"]["page"] != questions[letter][part][n]["page"] for n, q in examples.items()):
                    raise ValueError(f"{letter} {part}: a reviewed source page does not match the booklet.")
        result = assemble(all_parts, mapped, overrides, letter, base_letter, files[letter], review, key)
        output = ROOT / "data" / "papers" / f"{prefix}{letter.lower()}-{args.variant}.json"
        serialized = json.dumps(result, ensure_ascii=False, indent=2) + "\n"
        if output.exists() and output.read_bytes() != serialized.encode("utf-8"):
            raise ValueError(f"Refusing to overwrite an existing edition at {output}; retain the previous revision first.")
        if not output.exists():
            results[output] = serialized
    for output, serialized in results.items():
        output.write_text(serialized, encoding="utf-8", newline="\n")


if __name__ == "__main__":
    main()
