#!/usr/bin/env python3
"""Checks who imports from whom in web/src (docs/design.md, section 20).

  ui, api          import from nothing else in src
  modules/<name>   import from app, ui, api and themselves, never from another module
  app              may import from all: it opens the modules
  app/licenses.ts  alone reads above src: the license texts of the repository

And no two files of a folder whose names differ only in case (Rows.tsx and rows.ts): on Windows and macOS an import of one finds the other, and nothing
compiles there.

Run: python3 tools/check_imports.py [folder]
"""
import re
import sys
from pathlib import Path

IMPORT = re.compile(r"""(?:\bfrom\s*|\bimport\s*\(?\s*|\bvi\.mock\s*\(\s*)["']([^"']+)["']""")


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
        here = part(file.relative_to(src))
        for target in IMPORT.findall(file.read_text(encoding="utf-8")):
            if not target.startswith("."):
                if target.startswith(("/", "src/", "@/", "~")):
                    faults.append(f"{file.relative_to(src)}: write {target} as a relative path")
                continue
            to = (file.parent / target).resolve()
            if not to.is_relative_to(src):
                if file.relative_to(src).as_posix() == "app/licenses.ts" and re.fullmatch(r"\.\./\.\./\.\./(NOTICE|LICENSE[\w.-]*)\?raw", target):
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
