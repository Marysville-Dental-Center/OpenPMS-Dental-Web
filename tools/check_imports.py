#!/usr/bin/env python3
"""Checks who imports from whom in web/src (docs/design.md, section 20).

  ui, api          import from nothing else in src
  modules/<name>   import from app, ui, api and themselves, never from another module
  app              may import from all: it opens the modules
  above src        two files read, and no third: app/licenses.ts the license texts of the repository, and modules/prescriptions/places.ts the built-in
                   layouts of prescriptions, of which the web server's papers and the page have one copy

And no two files of a folder whose names differ only in case (Rows.tsx and rows.ts): on Windows and macOS an import of one finds the other, and nothing
compiles there.

And no list of clinics made past the shared choice (app/clinics.ts), which knows to which clinics somebody is limited. Where all of them are meant, as for
their names, "every clinic:" stands in a comment on the line or the one before it, with the reason.

And nothing that makes text into markup, or vouches for it against the page's security policy (docs/design.md, section 15). Two places may, and no third:
app/xml.ts reads XML and gives out only what it has read, and ui/image-viewer/useFiltered.ts vouches for the address of its one worker. Tests may look at
what stands in a page.

Run: python3 tools/check_imports.py [folder]
"""
import re
import sys
from pathlib import Path

IMPORT = re.compile(r"""(?:\bfrom\s*|\bimport\s*\(?\s*|\bvi\.mock\s*\(\s*)["']([^"']+)["']""")

CLINICS = re.compile(r"\bClinics\b(?:\s*\?\?\s*\[\])?\)*\s*\??\.\s*(?:filter|map|flatMap|toSorted|slice)\(")


MARKUP = re.compile(
    r"\b(DOMParser|createPolicy|innerHTML|outerHTML|insertAdjacentHTML|dangerouslySetInnerHTML|srcDoc|srcdoc|createContextualFragment|setHTMLUnsafe"
    r"|parseHTMLUnsafe)\b|\b(document\.write)"
)
# app/tests-unit.ts only names it, in the words for a unit test that wanted a page.
MAY_MARKUP = {
    "app/xml.ts": {"DOMParser", "createPolicy"},
    "app/tests-unit.ts": {"DOMParser"},
    "ui/image-viewer/useFiltered.ts": {"createPolicy"},
}

ABOVE_SRC = {
    "app/licenses.ts": r"\.\./\.\./\.\./(NOTICE|LICENSE[\w.-]*)\?raw",
    "modules/prescriptions/places.ts": r"(\.\./){4}crates/web-server/src/papers/filled/prescriptions\.json",
}


def markup_faults(name, text):
    """What of it isn't allowed in the file of this name. What a comment says is nothing that is done."""
    found = []
    for at, line in enumerate(text.split("\n"), 1):
        if re.match(r"\s*(//|/?\*)", line):
            continue
        for one in MARKUP.finditer(line):
            word = one[1] or one[2]
            if word not in MAY_MARKUP.get(name, ()):
                found.append(f"{name}:{at}: {word}: XML is read by rootOf in app/xml.ts, and the page itself is made by React alone")
    return found


def part(path):
    """("modules", "chart") for src/modules/chart/..., ("ui", "") for src/ui/..., ("", "") for src/main.tsx."""
    if len(path.parts) < 2:
        return "", ""
    return (path.parts[0], path.parts[1]) if path.parts[0] == "modules" and len(path.parts) > 2 else (path.parts[0], "")


def main():
    src = Path(sys.argv[1] if len(sys.argv) > 1 else Path(__file__).resolve().parent.parent / "web" / "src").resolve()
    files = sorted(f for f in src.rglob("*") if f.suffix in (".ts", ".tsx"))
    faults = []
    names = {}
    for file in files:
        other = names.setdefault((file.parent, file.stem.lower()), file)
        if other.stem != file.stem:
            faults.append(f"{file.relative_to(src)}: its name differs from {other.name} only in case")
    for file in files:
        name = file.relative_to(src).as_posix()
        if name == "app/clinics.ts" or ".test." in name or "/made-up/" in name or "testing" in file.name:
            continue
        text = file.read_text(encoding="utf-8")
        lines = text.split("\n")
        for found in CLINICS.finditer(text):
            at = text.count("\n", 0, found.start())
            if "every clinic:" not in "\n".join(lines[max(at - 1, 0) : at + 1]):
                faults.append(f"{name}:{at + 1}: a list of clinics past the shared choice: take it from useClinics in app/clinics.ts")
    for file in files:
        if ".test." not in file.name:
            faults += markup_faults(file.relative_to(src).as_posix(), file.read_text(encoding="utf-8"))
    for file in files:
        here = part(file.relative_to(src))
        for target in IMPORT.findall(file.read_text(encoding="utf-8")):
            if not target.startswith("."):
                if target.startswith(("/", "src/", "@/", "~")):
                    faults.append(f"{file.relative_to(src)}: write {target} as a relative path")
                continue
            to = (file.parent / target).resolve()
            if not to.is_relative_to(src):
                if re.fullmatch(ABOVE_SRC.get(file.relative_to(src).as_posix(), "(?!)"), target):
                    continue
                faults.append(f"{file.relative_to(src)}: {target} leads out of src")
                continue
            there = part(to.relative_to(src) / "_")
            allowed = here[0] in ("", "app") or there == here or (here[0] == "modules" and there[0] in ("app", "ui", "api"))
            if not allowed:
                faults.append(f"{file.relative_to(src)}: {'/'.join(filter(None, here))} may not import from {'/'.join(filter(None, there)) or 'src'}")
    for f in faults:
        print("FAULT:", f)
    print(f"{len(files)} files, {len(faults)} faults")
    return 1 if faults or not files else 0


if __name__ == "__main__":
    sys.exit(main())
