#!/usr/bin/env python3
"""Finds saves that could write over a colleague's work unseen (docs/ui.md, "For someone who comes from Open Dental", 6).

`If-Match` is the version on which typing began, never that of the newest read: a page reads anew while one types, and a save with the newest version is
taken although nobody has seen what it writes over. So in a file with fields of its own (`useState` beside a field to type in) the version of a save comes
from `useForm`, `useBegun`, `useDraft`, a `useState`, or a read made for that save. What is taken from a query or a prop is a fault, unless the line above says why it
is right:

    // newest: why nothing typed can be lost

And it finds saves that the server can only refuse: the API takes them only with a version (web/src/api/wants-version.ts), and none goes along.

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
SAVE = re.compile(r'const (?:(?P<given>\{[^}]*\})|(?P<name>\w+)) = useSave\(\s*"(?P<operation>\w+)"')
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


def arguments_at(text, start):
    """The arguments of a call, from its bracket on."""
    depth, begin, quote, found = 0, start + 1, None, []
    for at in range(start, len(text)):
        sign = text[at]
        if quote:
            quote = None if sign == quote and text[at - 1] != "\\" else quote
        elif sign in "\"'`":
            quote = sign
        elif sign in "([{":
            depth += 1
        elif sign in ")]}":
            depth -= 1
            if depth == 0:
                return [one for one in (*found, text[begin:at].strip()) if one]
        elif sign == "," and depth == 1:
            found.append(text[begin:at].strip())
            begin = at + 1
    return []


def lacking(text, wanted):
    """Calls of a save with its inputs alone, or with options that name no version. A save that is handed on, as into a hook, isn't followed."""
    found = []
    for made in SAVE.finditer(text):
        operation = made.group("operation")
        if operation not in wanted:
            continue
        given = made.group("given")
        name = (re.search(r"save\s*:\s*(\w+)", given) or [None, "save"])[1] if given else made.group("name")
        # Another save of the same name begins another part of the file.
        rest = text[made.end() :]
        other = re.search(rf"\bconst (?:\{{ save(?:\s*:\s*)?{'' if name == 'save' else name}\b|{name} = )", rest)
        part = rest[: other.start()] if other else rest
        for call in re.finditer(rf"(?<![\w.]){name}(?:\.save)?\(", part):
            inputs, *options = arguments_at(part, call.end() - 1) or [""]
            is_bare = not options or (options[0].startswith("{") and not re.search(r"etag|\.\.\.", options[0]))
            if inputs.startswith("{") and is_bare:
                found.append((text[: made.end() + call.start()].count("\n") + 1, f"{operation} is sent without the version that the API wants"))
    return found


def main():
    src = Path(sys.argv[1] if len(sys.argv) > 1 else Path(__file__).resolve().parent.parent / "web" / "src")
    wanted = set(re.findall(r'^  "(\w+)",$', (src / "api" / "wants-version.ts").read_text(encoding="utf-8"), re.M))
    files = [one for one in sorted(src.rglob("*.tsx")) if not one.name.endswith(".test.tsx")]
    count = 0
    for file in files:
        for line, text in faults_of(file.read_text(encoding="utf-8")):
            count += 1
            print(f"FAULT: {file.relative_to(src).as_posix()}:{line}: {text}")
    for file in [one for one in sorted(src.rglob("*.ts*")) if ".test." not in one.name and one.parent.name != "api"]:
        for line, text in lacking(file.read_text(encoding="utf-8"), wanted):
            count += 1
            print(f"FAULT: {file.relative_to(src).as_posix()}:{line}: {text}")
    print(f"{len(files)} files, {count} faults")
    return 1 if count or not files else 0


if __name__ == "__main__":
    sys.exit(main())
