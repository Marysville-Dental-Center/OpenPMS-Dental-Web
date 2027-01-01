#!/usr/bin/env python3
"""Makes web/src/app/pages.data.ts and web/src/app/old-names.data.ts from the tables of docs/parity.md, so that the menus and the search of
the page know each place, each old menu entry and each old window.

Run: python3 tools/places.py           writes both
     python3 tools/places.py --check   says whether they are as the tables are now
"""
import csv
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
HEAD = """// SPDX-License-Identifier: AGPL-3.0-or-later
// Made by tools/places.py from docs/inventory and docs/parity-*.tsv. Never edit it here.
"""


def read(name):
    with open(ROOT / "docs" / name, encoding="utf-8", newline="") as file:
        return list(csv.DictReader(file, delimiter="\t", quoting=csv.QUOTE_NONE))


def rows(name, what, lines):
    body = "".join(f"  {json.dumps(line, ensure_ascii=False, separators=(',', ':'))},\n" for line in lines)
    return f"\n/** {what} */\nexport const {name}: readonly (readonly string[])[] = [\n{body}];\n"


def main():
    pages = read("inventory/judged-pages.tsv")
    by_class = {row["Class"]: row["Page"] for row in read("inventory/judged-windows.tsv")}
    by_entry = {(row["Place"], row["Entry"]): row["Page"] for row in read("inventory/judged-entries.tsv")}

    menu, others = [], []
    for row in read("parity-entries.tsv"):
        where, old = row["Where"], row["OldEntry"]
        line = [old, by_entry.get((where, old), ""), row["NewPlace"]]
        if where == "Main menu":
            menu.append(line)
        elif line[1] and row["NewPlace"] != "Label":
            others.append([where, *line])

    windows, seen = [], set()
    for row in read("parity-windows.tsv"):
        page = by_class.get(row["Window"], "")
        title = row["Title"].replace("\\'", "'").strip()
        if not title or page in ("", "gone", "shared", "server-tool") or (title, page) in seen:
            continue
        seen.add((title, page))
        windows.append([title, page, row["Does"]])

    made = {
        "pages.data.ts": HEAD
        + rows("pages", "Each place: id, address, title, area, what one does there.", [[p["Id"], p["Address"], p["Title"], p["Area"], p["What"]] for p in pages])
        + rows("menu", "The main menu of the Windows app, in its order: old path, id of the place (empty for a group), what stands there now.", menu),
        "old-names.data.ts": HEAD
        + rows("entries", "Buttons and menus outside the main menu: where it was, its old name, id of the place, what stands there now.", others)
        + rows("windows", "Windows of the Windows app: title, id of the place, what one did there.", windows),
    }
    old = [name for name, text in made.items() if not (path := ROOT / "web/src/app" / name).exists() or path.read_text(encoding="utf-8") != text]
    if "--check" in sys.argv[1:]:
        for name in old:
            print(f"FAULT: web/src/app/{name} is older than the tables: run tools/places.py")
        return 1 if old else 0
    for name in old:
        (ROOT / "web/src/app" / name).write_text(made[name], encoding="utf-8")
    print(f"{len(pages)} places, {len(menu)} menu entries, {len(others)} other entries, {len(windows)} windows; written: {', '.join(old) or 'nothing'}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
