#!/usr/bin/env python3
"""Checks that no answer of the API is kept in memory although nobody hears when it gets old (docs/design.md, "What nobody tells of isn't kept").

An answer stays until an event makes it old: one of the specification (`x-changed-by`, web/src/api/changed-by.ts), or one that the page names (`old`).
`useApi` keeps an answer with neither only as long as it is on the screen, and reads it anew each time that something opens. Whoever uses the memory
without `useApi` has to say the same by themselves: `meta` with the types of the events, or `gcTime: 0`. Where an answer never changes while the page
is open, `// stays:` with the reason stands on the line or the one before it.

Run: python3 tools/check_reads.py [--list]
     --list   also the reads by `useApi` with neither, each with its places: they cost a request at each opening
"""
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "web/src"
OWN = re.compile(r"\b(?:useQuery|useQueries|useInfiniteQuery)(?:<[^()]*>)?\(")
READS = re.compile(r"\buseApis?\(")


def call(text, at):
    """From the opening bracket to the one that closes it. Brackets in strings come in pairs here."""
    depth = 0
    for i in range(at, len(text)):
        if text[i] in "([{":
            depth += 1
        elif text[i] in ")]}":
            depth -= 1
            if depth == 0:
                return text[at : i + 1]
    return text[at:]


def main():
    told = set(re.findall(r"^  (\w+): \[", (SRC / "api/changed-by.ts").read_text(encoding="utf-8"), re.M))
    faults, untold, count = [], {}, 0
    for file in sorted(SRC.rglob("*.ts*")):
        if ".test." in file.name:
            continue
        text = file.read_text(encoding="utf-8")
        lines = text.split("\n")
        name = file.relative_to(ROOT)
        for found in OWN.finditer(text):
            count += 1
            line = text[: found.start()].count("\n")
            inside = call(text, found.end() - 1)
            if re.search(r"\bmeta\b|\bgcTime: 0\b", inside) or any("// stays:" in one for one in lines[max(0, line - 1) : line + 1]):
                continue
            faults.append(f"{name}:{line + 1}: keeps an answer, and nobody hears when it gets old: meta with the types, gcTime: 0, or // stays: why.")
        for found in READS.finditer(text):
            inside = call(text, found.end() - 1)
            what = re.match(r'\(\s*"(\w+)"', inside)
            if not what:
                continue
            count += 1
            if what[1] not in told and not re.search(r"\bold\b|\bchanging\b", inside):
                untold.setdefault(what[1], []).append(f"{name}:{text[: found.start()].count(chr(10)) + 1}")
    if "--list" in sys.argv[1:]:
        for operation, places in sorted(untold.items()):
            print(f"{operation}: {', '.join(places)}")
    for fault in faults:
        print("FAULT:", fault)
    print(f"{count} reads, {sum(map(len, untold.values()))} of them anew at each opening, {len(faults)} faults")
    return 1 if faults else 0


if __name__ == "__main__":
    sys.exit(main())
