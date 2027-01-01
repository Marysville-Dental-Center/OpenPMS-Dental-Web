#!/usr/bin/env python3
# SPDX-License-Identifier: AGPL-3.0-or-later
"""Finds the fields for a day, a time or an amount whose page throws away that they can't be read.

Such a field gives `null` for 13/45 or 1x, and says as the second argument of `onChange` what is wrong. Nothing is saved meanwhile (ui/wrong.tsx),
but a list, a report or a question that goes by the value would take it for empty: from the beginning, no limit, everybody. So the handler either
takes the fault, or is one of these:

    onChange={ifRead(setDay)}          the value from before stays, and the field says what is wrong
    onChange={take("day")}             a form of useForm takes the fault itself
    onChange={() => {}} onDone={...}   only what stands at the end counts, and only if it can be read

    python3 tools/check_fields.py      names each that is none of them, and ends with 1 if there is one
"""
import pathlib
import re
import sys

WEB = pathlib.Path(__file__).resolve().parent.parent / "web" / "src"
FIELD = re.compile(r"<(DateField|DateTimeField|TimeField|MoneyField)\b")
HANDLER = re.compile(r"\bonChange=\{")
GOOD = (
    re.compile(r"(?:form\.)?take\("),
    re.compile(r"ifRead\("),
    # Given on as it came, with its type.
    re.compile(r"onChange$"),
    re.compile(r"\(\s*(?:\w+|\{[^}]*\})\s*,\s*[a-zA-Z]\w*\s*\)\s*=>"),
)
NOTHING = re.compile(r"\(\)\s*=>")


def closing(text: str, at: int) -> int:
    """The place behind the brace that closes the one before `at`."""
    depth = 1
    while depth and at < len(text):
        depth += {"{": 1, "}": -1}.get(text[at], 0)
        at += 1
    return at


def element(text: str, at: int) -> str:
    """The opening tag that begins at `at`."""
    end = at
    while end < len(text):
        if text[end] == "{":
            end = closing(text, end + 1)
            continue
        if text[end] == ">":
            return text[at:end]
        end += 1
    return text[at:]


def faults(text: str) -> list[tuple[int, str]]:
    found = []
    for field in FIELD.finditer(text):
        tag = element(text, field.start())
        handler = HANDLER.search(tag)
        if not handler:
            continue
        code = tag[handler.end() : closing(tag, handler.end()) - 1].strip()
        is_good = any(one.match(code) for one in GOOD) or (NOTHING.match(code) and "onDone=" in tag)
        if not is_good:
            found.append((text.count("\n", 0, field.start()) + 1, field[1]))
    return found


def main() -> int:
    count = bad = 0
    for path in sorted(WEB.rglob("*.tsx")):
        place = path.relative_to(WEB)
        # The fields themselves, tests, and the pages that only show the parts.
        if path.name.endswith(".test.tsx") or place.parts[0] == "ui" or place.parts[:2] == ("app", "dev"):
            continue
        count += 1
        for line, name in faults(path.read_text(encoding="utf-8")):
            bad += 1
            print(f"FAULT: web/src/{place}:{line}: {name} throws away that it can't be read. Take the fault, or use ifRead (ui/wrong.tsx).")
    print(f"{count} files, {bad} faults")
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main())
