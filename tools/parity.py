#!/usr/bin/env python3
"""Joins what was derived from the source with what people judged, and writes the parity tables.

Reads  docs/inventory/derived-windows.tsv, derived-entries.tsv   made by tools/inventory.py
       docs/inventory/judged-pages.tsv, judged-windows.tsv, judged-entries.tsv, features.tsv   written by hand
       In judged-entries.tsv the last column, FoundByHand, stands only in rows of entries that tools/inventory.py can't find, such as a tab, a list
       or a button made in code. It says where in the source the entry is: the file, and the control where that helps.
Writes docs/parity-windows.tsv, docs/parity-entries.tsv
       the parts of docs/parity.md and docs/plan.md between "generated" marks

Fails when a window or a menu entry has no place, a judged entry is neither in the source's list nor found by hand, a place is unknown, a place of phase 7 has no step, a new feature has no description,
or a document names an operation that the specification does not have (with --spec), or links to something that is not there.
It doesn't fail when one program lacks a new feature that the other has: it names it, here and in docs/parity.md.

Run: python3 tools/parity.py [--spec ../OpenPMS-Dental-API]
"""
import argparse
import csv
import re
import subprocess
import sys
from collections import Counter, defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DOCS, INV = ROOT / "docs", ROOT / "docs" / "inventory"
FORMS = {
    "page": "Page", "section": "Section of a page", "panel": "Side panel", "inline": "Edited in place", "picker": "Picker in a field",
    "dialog": "Dialog", "report": "Choices of a report", "setup": "Setup page or a part of one", "shared": "Shared part",
    "helper": "Needs the helper", "gone": "Falls away",
}
NOT_BUILT = {"gone"}
PHASES = {"0": "Foundation", "1": "Look", "2": "Front desk's day", "3": "Chairside", "4": "Images", "5": "Insurance and billing",
          "6": "Running the office", "7": "Specialties"}
NO_PLACE = {"gone", "server-tool", "windows-app"}
# Phase 7 has an order of its own: column Step of judged-pages.tsv. 8 was daycare, which isn't built; the others keep their numbers.
STEPS = {"1": "Editors and languages", "2": "Chairside, the rest", "3": "Patients, CRM and phone", "4": "Front office, the rest",
         "5": "Exchange with other systems", "6": "EHR", "7": "Public health and dental school", "9": "Canadian claims",
         "10": "Central Manager"}
POINTS = {"S": 1, "M": 3, "L": 8}


def read(path):
    with open(path, encoding="utf-8") as f:
        return list(csv.DictReader(f, delimiter="\t", quoting=csv.QUOTE_NONE))


def write(path, rows, heads):
    with open(path, "w", encoding="utf-8", newline="") as f:
        f.write("\t".join(heads) + "\n")
        for r in rows:
            f.write("\t".join(str(r[h]).strip() for h in heads) + "\n")


def table(heads, rows):
    line = lambda cells: "| " + " | ".join(str(c).replace("|", "/") for c in cells) + " |"
    return "\n".join([line(heads), "|" + "---|" * len(heads)] + [line(r) for r in rows])


def main():
    args = argparse.ArgumentParser()
    args.add_argument("--spec", help="checkout of the API specification, to check the names of operations")
    args = args.parse_args()
    faults = []

    pages = {p["Id"]: p for p in read(INV / "judged-pages.tsv")}
    derived = [w for w in read(INV / "derived-windows.tsv") if w["Kind"] == "window"]
    controls = sum(1 for w in read(INV / "derived-windows.tsv") if w["Kind"] == "control")
    judged = {w["Class"]: w for w in read(INV / "judged-windows.tsv")}
    entries = read(INV / "derived-entries.tsv")
    places = defaultdict(list)
    for e in read(INV / "judged-entries.tsv"):
        places[(e["Place"], e["Entry"])].append(e)

    windows = []
    for w in derived:
        j = judged.get(w["Class"])
        if not j:
            faults.append(f"window without a place: {w['Class']}")
            continue
        if j["Page"] not in pages:
            faults.append(f"unknown place {j['Page']} of {w['Class']}")
            continue
        if j["Form"] not in FORMS:
            faults.append(f"unknown form {j['Form']} of {w['Class']}")
        p = pages[j["Page"]]
        ops = [o.rsplit(":", 1)[0] for o in w["Operations"].split()]
        windows.append({
            "Window": w["Class"], "Title": w["Title"], "Does": j["Does"], "OldPlace": w["OpenedFrom"], "NewPlace": p["Title"],
            "Address": p["Address"], "Form": FORMS[j["Form"]], "Size": j["Size"], "Phase": p["Parity"], "Why": j["Reason"],
            "Operations": " ".join(ops), "_page": j["Page"], "_form": j["Form"]})
    for c in judged:
        if c not in {w["Class"] for w in derived}:
            faults.append(f"judged, but not in the source: {c}")

    listed = Counter((e["Place"], e["Entry"]) for e in entries)
    by_hand = []
    for key, rows in places.items():
        for j in rows:
            if j["FoundByHand"] and listed[key]:
                faults.append(f"marked as found by hand, but the script finds it: {key[0]}: {key[1]}")
            elif j["FoundByHand"]:
                by_hand.append(j)
        if sum(1 for j in rows if not j["FoundByHand"]) > listed[key]:
            faults.append(f"judged entry that isn't in the source's list (if it is in the source, say where in FoundByHand): {key[0]}: {key[1]}")

    menu = []
    for e in entries:
        if e["Note"] == "group":
            menu.append({"Where": e["Place"], "OldEntry": e["Entry"], "NewPlace": "Group of entries, the same group", "Address": "", "_page": "shell"})
            continue
        found = places.get((e["Place"], e["Entry"]))
        if not found:
            faults.append(f"menu entry without a place: {e['Place']}: {e['Entry']}")
            continue
        j = found.pop(0) if len(found) > 1 else found[0]
        if j["Page"] not in pages:
            faults.append(f"unknown place {j['Page']} of entry {e['Entry']}")
            continue
        menu.append({"Where": e["Place"], "OldEntry": e["Entry"], "NewPlace": j["New"], "Address": pages[j["Page"]]["Address"], "_page": j["Page"]})
    for j in by_hand:
        if j["Page"] not in pages:
            faults.append(f"unknown place {j['Page']} of entry {j['Entry']}")
            continue
        # Behind its own group, or else behind the last group of the same module.
        module = j["Place"].partition(":")[0]
        same = [i for i, m in enumerate(menu) if m["Where"] == j["Place"]] or [i for i, m in enumerate(menu) if m["Where"].partition(":")[0] == module]
        menu.insert(same[-1] + 1 if same else len(menu), {
            "Where": j["Place"], "OldEntry": j["Entry"], "NewPlace": j["New"], "Address": pages[j["Page"]]["Address"], "_page": j["Page"]})

    write(DOCS / "parity-windows.tsv", windows, ["Window", "Title", "Does", "OldPlace", "NewPlace", "Address", "Form", "Size", "Phase", "Why", "Operations"])
    write(DOCS / "parity-entries.tsv", menu, ["Where", "OldEntry", "NewPlace", "Address"])

    built = [w for w in windows if w["_form"] not in NOT_BUILT]
    real = {i: p for i, p in pages.items() if i not in NO_PLACE}
    parts = {}
    by_form = Counter(w["_form"] for w in windows)
    parts["totals"] = table(["", "Number"], [
        ["Windows in the source of the Windows app", len(windows)],
        ["of them that get a place in the web app", len(built)],
        ["of them that fall away", by_form["gone"]],
        ["**Places in the web app** (pages, panels, parts with a title)", len(real)],
        ["Entries of menus, toolbars and right-click menus", sum(1 for e in entries if e["Note"] != "group") + len(by_hand)],
        ["of them found by hand, as the script can't see them", len(by_hand)],
        ["Groups of entries", sum(1 for e in entries if e["Note"] == "group")],
        ["Controls with a screen of their own inside windows, counted with their window", controls],
    ])
    parts["forms"] = table(["What becomes of a window", "Windows"], [[FORMS[f], by_form[f]] for f in FORMS])
    why = Counter()
    for w in windows:
        if w["_form"] == "gone":
            why[w["Why"].split(":")[0]] += 1
    names = {"not in use in the Windows app": "Not in use in the Windows app", "server": "Work of an administrator, done on the server",
             "mechanics": "Windows mechanics: the browser or the server does it", "test": "Programmers' test windows",
             "ended": "Ends in the Windows app too (wiki, daycare, queries in SQL, report files)"}
    parts["gone"] = table(["Why", "Windows"], [[names.get(k, k), n] for k, n in why.most_common()])
    size = Counter((w["Phase"], w["Size"]) for w in built)
    psize = Counter((p["Parity"], p["Size"]) for p in real.values())
    rows = []
    for ph in PHASES:
        a, b = [size[(ph, s)] for s in "SML"], [psize[(ph, s)] for s in "SML"]
        first = sum(1 for p in real.values() if p["First"] == ph)
        rows.append([f"{ph} {PHASES[ph]}", first, sum(b), *b, sum(a), *a])
    rows.append(["**All**"] + [f"**{sum(r[i] for r in rows)}**" for i in range(1, 10)])
    parts["phases"] = table(["Phase", "Places first seen", "Places complete", "S", "M", "L", "Windows covered", "S", "M", "L"], rows)
    areas = list(dict.fromkeys(p["Area"] for p in pages.values()))
    inarea = Counter(pages[w["_page"]]["Area"] for w in built)
    parts["areas"] = table(["Area", "Windows", "Places"], [[a, inarea[a], sum(1 for p in real.values() if p["Area"] == a)] for a in areas])

    for i, p in real.items():
        if (p["Parity"] == "7") != (p["Step"] in STEPS):
            faults.append(f"place {i}: a place that is complete in phase 7 has one of the steps {', '.join(STEPS)}, no other place has one")
    rows = []
    for n, name in STEPS.items():
        mine = [(i, p) for i, p in real.items() if p["Step"] == n]
        rows.append([n, name, ", ".join(p["Title"] for _, p in mine), sum(1 for w in built if w["_page"] in {i for i, _ in mine}),
                     sum(POINTS[p["Size"]] for _, p in mine)])
    parts["steps"] = table(["Step", "Part", "Places", "Windows", "Size"], rows)

    points = {ph: sum(POINTS[p["Size"]] for p in real.values() if p["Parity"] == ph) for ph in PHASES}
    print("size of the places by phase:", " ".join(f"{ph}:{n}" for ph, n in points.items()), "all:", sum(points.values()))

    features, lacks = read(INV / "features.tsv"), []
    for f in features:
        if f["Place"] not in real:
            faults.append(f"feature '{f['Feature']}': unknown place {f['Place']}")
            continue
        if not re.match(r"https://\S+$", f["Description"]) and not (DOCS / f["Description"].partition("#")[0]).is_file():
            faults.append(f"feature '{f['Feature']}': no description at '{f['Description']}'")
        for c in f["WindowsApp"].split():
            if c != "-" and c not in {w["Class"] for w in derived}:
                faults.append(f"feature '{f['Feature']}': no window {c} in the Windows app")
        if f["WebApp"] not in ("yes", "-"):
            faults.append(f"feature '{f['Feature']}': column WebApp is yes or -")
        for column, program in (("WindowsApp", "Windows app"), ("WebApp", "Web app")):
            if f[column] == "-":
                lacks.append([program, f["Feature"], f["Since"], pages[f["Place"]]["Title"], pages[f["Place"]]["Parity"]])
    for l in lacks:
        print(f"  {l[0]} lacks: {l[1]} (since {l[2]}, place {l[3]}, phase {l[4]})")
    parts["features"] = f"New features written down: {len(features)}. In both programs: {len(features) - len({l[1] for l in lacks})}.\n"
    if lacks:
        parts["features"] += "\n" + table(["Lacks it", "Feature", "Since", "Place", "Phase"], lacks)

    with_ops = [w for w in built if w["Operations"]]
    parts["operations"] = table(["", "Number"], [
        ["Windows with a place whose operations could be read from the source", len(with_ops)],
        ["Windows with a place without one", len(built) - len(with_ops)],
        ["Different operations reached from all windows", len({o for w in windows for o in w["Operations"].split()})],
    ])

    per = defaultdict(list)
    for w in windows:
        per[w["_page"]].append(w)
    menus = defaultdict(list)
    for m in menu:
        menus[m["_page"]].append(m)
    out = []
    for a in areas:
        out.append(f"### {a}\n")
        out.append(table(["Place", "Address", "What it does", "Size", "First in", "Complete in", "Windows it takes in"],
                         [[p["Title"], f"`{p['Address']}`" if p["Address"].startswith("/") else p["Address"], p["What"], p["Size"], p["First"],
                           p["Parity"], sum(1 for w in per[i] if w["_form"] not in NOT_BUILT)] for i, p in real.items() if p["Area"] == a]) + "\n")
    parts["places"] = "\n".join(out)
    out = []
    for where in dict.fromkeys(m["Where"] for m in menu):
        rows = [[m["OldEntry"], m["NewPlace"], f"`{m['Address']}`" if m["Address"].startswith("/") else m["Address"]] for m in menu if m["Where"] == where]
        out.append(f"<details>\n<summary><b>{where}</b> ({len(rows)})</summary>\n\n" + table(["In the Windows app", "In the web app", "Address"], rows) + "\n\n</details>\n")
    parts["entries"] = "\n".join(out)

    texts = {name: (DOCS / name).read_text(encoding="utf-8") for name in ("parity.md", "plan.md")}
    for name, body in parts.items():
        mark = re.compile(rf"(<!-- generated:{name} -->\n).*?(<!-- /generated -->)", re.S)
        if sum(len(mark.findall(text)) for text in texts.values()) != 1:
            faults.append(f"docs/parity.md and docs/plan.md don't have exactly one place for '{name}'")
        for doc, text in texts.items():
            texts[doc] = mark.sub(lambda m: m.group(1) + "\n" + body + "\n" + m.group(2), text)
    for doc, text in texts.items():
        (DOCS / doc).write_text(text, encoding="utf-8")

    faults += check_documents(args.spec)
    print(f"{len(windows)} windows, {len(built)} with a place, {len(real)} places, {len(menu)} menu rows")
    for i in real:
        if not any(w["Operations"] for w in per[i]):
            print("  no operation read from the source:", i)
    for f in faults:
        print("FAULT:", f)
    return 1 if faults else 0


def slug(head):
    head = re.sub(r"[`*]", "", head.strip().lower())
    return re.sub(r"[^\w\- ]", "", head).replace(" ", "-")


def check_documents(spec):
    """Links between the documents, and names of operations against the specification."""
    faults, files = [], sorted(DOCS.glob("*.md")) + sorted((DOCS / "pages").glob("*.md")) + [ROOT / "README.md", ROOT / "CLAUDE.md"]
    files = [f for f in files if f.exists()]
    heads = {}
    for f in files:
        body = re.sub(r"```.*?```", "", f.read_text(encoding="utf-8"), flags=re.S)
        heads[f.resolve()] = {slug(h) for h in re.findall(r"^#+ (.+)$", body, re.M)}
    names = set()
    if spec:
        text = subprocess.run(["git", "-C", spec, "show", "origin/main:dist/openapi.yaml"], capture_output=True, text=True)
        if text.returncode:
            return [f"the specification can't be read: {text.stderr.strip()}"]
        names = set(re.findall(r"^\s+operationId: (\w+)", text.stdout, re.M))
    for f in files:
        body = f.read_text(encoding="utf-8")
        for target in re.findall(r"\]\(([^)\s]+)\)", body):
            if re.match(r"https?:", target):
                continue
            path, _, anchor = target.partition("#")
            to = (f.parent / path).resolve() if path else f.resolve()
            if not to.exists():
                faults.append(f"{f.name}: link to nothing: {target}")
            elif anchor and to in heads and anchor not in heads[to]:
                faults.append(f"{f.name}: no such heading: {target}")
        if names:
            for word in set(re.findall(r"`([a-z]+[A-Z]\w+)`", body)):
                if re.match(r"(get|list|create|update|delete|save|set|send|find|search|open|close|run|log|add|file|move|fill|allocate|upload|start|refresh|"
                            r"revoke|record|check|sign|stream|print|mark|reorder|complete|arrive|schedule|enroll|adopt|discard)", word) and word not in names:
                    faults.append(f"{f.name}: no such operation: {word}")
    return faults


if __name__ == "__main__":
    sys.exit(main())
