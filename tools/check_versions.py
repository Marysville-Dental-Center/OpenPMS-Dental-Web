#!/usr/bin/env python3
"""Finds saves that could write over a colleague's work unseen (docs/ui.md, "For someone who comes from Open Dental", 6).

`If-Match` is the version on which typing began, never that of the newest read: a page reads anew while one types, and a save with the newest version is
taken although nobody has seen what it writes over. So in a file with fields of its own (`useState` beside a field to type in) the version of a save comes
from `useForm`, `useBegun`, `useDraft`, a `useState`, or a read made for that save. What is taken from a query or a prop is a fault, unless the line above says why it
is right:

    // newest: why nothing typed can be lost

Run: python3 tools/check_versions.py [folder]
"""
import re
import sys
from pathlib import Path

FIELD = re.compile(
    r"<(?:\w*(?:Text|Number|Money|Date|Time|Note|Zip|Phone|Combo|Percent|Amount)\w*(?:Field|Box|Area|Input)|textarea|input|EditList|SwitchField|CheckField)\b"
)
KEEPS = re.compile(r"\buse(?:Begun|Form|Draft)(?:<[^>]*>)?\(")
VERSION = re.compile(r"\betag(?::| =) (\w+)(?:\??\.\w+)*\??\.\w*(?:etag|ETag)\b")
REASON = re.compile(r"(?://|\*) newest: \S")


def is_kept(name, text):
    """A state of the page, or what was read or answered for this very save."""
    return any(
        re.search(pattern, text)
        for pattern in (
            rf"const \[\{{?[^\]=]*\b{name}\b[^\]=]*\]\s*=\s*use(?:State|Ref)\b",
            rf"\b(?:const|let) {name}\b[^=;]*=[^;]*\bawait\b",
            rf"\b(?:const|let) \{{[^}}]*\b{name}\b[^}}]*\}}\s*=\s*await\b",
        )
    )


def faults_of(text):
    if "useState" not in text or not FIELD.search(text) or KEEPS.search(text):
        return []
    lines = text.splitlines()
    found = []
    for at, line in enumerate(lines):
        for name in VERSION.findall(line):
            if not is_kept(name, text) and not any(REASON.search(one) for one in lines[max(0, at - 3) : at + 1]):
                found.append((at + 1, line.strip()))
    return found


def main():
    src = Path(sys.argv[1] if len(sys.argv) > 1 else Path(__file__).resolve().parent.parent / "web" / "src")
    files = [one for one in sorted(src.rglob("*.tsx")) if not one.name.endswith(".test.tsx")]
    count = 0
    for file in files:
        for line, text in faults_of(file.read_text(encoding="utf-8")):
            count += 1
            print(f"FAULT: {file.relative_to(src).as_posix()}:{line}: {text}")
    print(f"{len(files)} files, {count} faults")
    return 1 if count or not files else 0


if __name__ == "__main__":
    sys.exit(main())
