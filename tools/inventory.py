#!/usr/bin/env python3
# Lists the screens of the Windows program from its source: windows, menu entries, toolbar and module buttons, context menus, reports'
# windows, and the operations of the API that the code behind each window can reach.
# Licensed under the GNU Affero General Public License, version 3 or later.
"""
  python3 tools/inventory.py --program ../OpenPMS-Dental --spec ../OpenPMS-Dental-API [--ref origin/main] [--spec-ref origin/main]

Reads both repositories at a commit (git archive, git show): no checkout is changed, nothing is built. Writes into docs/inventory/:

  derived-windows.tsv   one row per window or control: what the source says, nothing judged
  derived-entries.tsv   one row per menu entry, toolbar button, module button and context menu entry, with the window it opens

What a person judged stands in docs/inventory/judged-*.tsv and is never written by this script; tools/parity.py joins the two.

What is derived, and how far it can be trusted:
  * A window is a class that comes from Form, FormODBase, FrmODBase or Window, directly or through others. Its title is the text set in
    its designer file or XAML; "{...}" where the code puts it together.
  * OpenedFrom counts the classes that make the window. 0 means that no other class names it, which is a hint and no proof.
  * Operations: the code behind the window, and the methods it calls by name in the business library, four calls deep, looked through for
    the generated names of the API's operations. Calls through variables, events and delegates are not followed, and a method with several
    forms counts as one. So the list can miss an operation and can hold one that the window reaches only in a rare case.
"""
import argparse, collections, io, json, re, subprocess, sys, tarfile
from pathlib import Path

FOLDERS = ["OpenPmsDental", "WpfControlsOD", "OpenPmsDentalBusiness", "ImagingCapture", "OpenPmsDentalGraph", "CentralManager", "CodeBase", "ServiceManager"]
WINDOW_BASES = {"Form", "Window", "FrmODBase"}        # FrmODBase is a control that a frame shows as a window
CONTROL_BASES = {"UserControl"}
DEPTH = 4
# Called from almost everywhere for what is no part of the window's own work.
NOT_FOLLOWED = {"Security", "SecurityLogs", "Prefs", "PrefC", "Signalods", "Lans", "Lan", "Lang", "Logger", "Plugins", "ODException", "DataValid",
    "ComputerPrefs", "UserOdPrefs", "Cache", "CacheManager", "SetupListCalls", "ApiRouting", "ApiConnection", "ApiSession", "ReferenceData",
    "ReferenceDataStore", "Crud", "Meth", "ProgramEntry", "RecordNames"}

def git(repo, *args):
    return subprocess.run(["git", "-C", str(repo), *args], check=True, capture_output=True).stdout

def read_source(repo, ref):
    files = {}
    with tarfile.open(fileobj=io.BytesIO(git(repo, "archive", ref, *FOLDERS))) as tar:
        for member in tar:
            if member.isfile() and member.name.endswith((".cs", ".xaml")):
                files[member.name] = tar.extractfile(member).read().decode("utf-8", "replace").lstrip("\ufeff")
    return files

def strip_comments(text):
    """Comments go, strings stay, line numbers are not needed."""
    return re.sub(r'(@"(?:[^"]|"")*"|"(?:\\.|[^"\\\n])*"|\'(?:\\.|[^\'\\\n])+\')|//[^\n]*|/\*.*?\*/', lambda m: m.group(1) or " ", text, flags=re.S)

def block_end(text, start):
    """The position after the brace that closes the one at start; braces in strings are passed over."""
    depth = 0
    for m in re.compile(r'@"(?:[^"]|"")*"|"(?:\\.|[^"\\\n])*"|\'(?:\\.|[^\'\\\n])+\'|[{}]').finditer(text, start):
        if m.group() == "{":
            depth += 1
        elif m.group() == "}":
            depth -= 1
            if depth == 0:
                return m.end()
    return len(text)

CLASS = re.compile(r"\b(?:class)\s+(\w+)(?:<[^>{]*>)?\s*(?::\s*([\w.]+))?[^{;]*\{")
MARK = re.compile(r'@"(?:[^"]|"")*"|"(?:\\.|[^"\\\n])*"|\'(?:\\.|[^\'\\\n])+\'|[{};]')

def members(body):
    """(name, parameters, body) of each method and property in the braces of a class."""
    depth, head, start = 0, 1, 0
    for m in MARK.finditer(body):
        c = m.group()
        if c == "{":
            depth += 1
            if depth == 1:
                head = m.end()
            elif depth == 2:
                start = m.start()
        elif c == "}":
            if depth == 2:
                title = body[head:start]
                found = re.search(r"\b(\w+)\s*(?:<[\w\s,]+>)?\s*\(", re.sub(r"\[[^\]]*\]", " ", title)) or re.search(r"(\w+)\s*(?:=>?\s*)?$", title.strip())
                if found and not re.search(r"\b(class|enum|struct|interface)\b", title):
                    yield found.group(1), title[title.find("("):] if "(" in title else "", body[start:m.end()]
                head = m.end()
            depth -= 1
        elif c == ";" and depth == 1:
            head = m.end()

class Code:
    def __init__(self):
        self.base = {}
        self.bodies = collections.defaultdict(list)     # class -> bodies, designer files apart
        self.designer = collections.defaultdict(list)
        self.files = collections.defaultdict(set)
        self.summary = {}

def read_classes(files):
    code = Code()
    for name, raw in files.items():
        if not name.endswith(".cs") or "/Crud/" in name or "/Generated/" in name or "/obj/" in name:
            continue
        text = strip_comments(raw)
        is_designer = name.lower().endswith(".designer.cs")
        for m in CLASS.finditer(text):
            cls, base = m.group(1), m.group(2)
            body = text[m.end() - 1:block_end(text, m.end() - 1)]
            (code.designer if is_designer else code.bodies)[cls].append(body)
            code.files[cls].add(name)
            if base and cls != "FrmODBase" and base.split(".")[-1] not in ("IDisposable",):
                code.base.setdefault(cls, base.split(".")[-1])
        for m in re.finditer(r"\bclass\s+(\w+)", raw):
            before = raw[max(0, m.start() - 1500):m.start()].splitlines()
            while before and not before[-1].lstrip().startswith("///") and re.fullmatch(r"\s*(\[.*\]|[\w\s]*)\s*", before[-1]):
                before.pop()
            told = []
            while before and before[-1].lstrip().startswith("///"):
                told.insert(0, before.pop().strip().lstrip("/"))
            found = re.search(r"<summary>(.*?)(?:</summary>|$)", " ".join(told))
            if found:
                code.summary.setdefault(m.group(1), " ".join(re.sub(r"<[^>]+>", "", found.group(1)).split()))
    return code

def kind_of(cls, code):
    seen = set()
    while cls in code.base and cls not in seen:
        seen.add(cls)
        cls = code.base[cls]
        if cls in WINDOW_BASES:
            return "window"
        if cls in CONTROL_BASES:
            return "control"
    return None

def methods_of(code):
    """class -> method -> (operations, calls). Overloads are taken together."""
    table = {}
    for cls, bodies in code.bodies.items():
        methods = collections.defaultdict(lambda: [set(), set()])
        for body in bodies:
            for name, parameters, part in members(body):
                ops, calls = look(part, parameters, cls)
                methods[name][0] |= ops
                methods[name][1] |= calls
        table[cls] = methods
    return table

ROWS = re.compile(r"\bApiRows\.(List|Insert|Update|Delete|Get\w*|Sync)\s*(?:<(\w+)>)?\(\s*(?:new\s+(?:[\w.]+\.)?(\w+)Filter|(\w+))?")
VERB = {"List": "list", "Insert": "create", "Update": "update", "Delete": "delete", "Sync": "sync"}

def look(part, parameters, cls):
    ops = {("op", x) for x in re.findall(r"\bApiOperations\.(\w+)", part)}
    for verb, generic, filtered, variable in ROWS.findall(part):
        table = generic or filtered
        if not table and variable:
            found = re.search(r"\b([A-Z]\w+)\s+" + re.escape(variable) + r"\b", parameters + ";" + part)
            table = found.group(1) if found else None
        if table:
            ops.add(("row", VERB.get(verb, "get"), table))
    calls = set(re.findall(r"\b([A-Z]\w+)\.(\w+)\s*\(", part)) | {(cls, x) for x in re.findall(r"(?<![\w.])([A-Z]\w+)\s*\(", part)}
    return ops, calls

def operations(cls, table, windows):
    """(operation, calls away) of what the class's code reaches."""
    found, seen = {}, set()
    level = {(cls, m) for m in table.get(cls, {})}
    for depth in range(DEPTH + 1):
        following = set()
        for key in level:
            if key in seen:
                continue
            seen.add(key)
            entry = table.get(key[0], {}).get(key[1])
            if entry is None:
                continue
            for op in entry[0]:
                found.setdefault(op, depth)
            for owner, method in entry[1]:
                if owner in NOT_FOLLOWED or owner not in table or (owner != cls and owner in windows):
                    continue
                following.add((owner, method))
        level = following
    return found

def spec_names(spec_repo, ref):
    """What the specification has: by lower-case operationId, and the simple operation of each verb and table."""
    try:
        import yaml
    except ImportError:
        sys.exit("python3-yaml is needed")
    doc = yaml.load(git(spec_repo, "show", f"{ref}:dist/openapi.yaml"), Loader=getattr(yaml, "CSafeLoader", yaml.SafeLoader))
    return {op["operationId"].lower(): op["operationId"] for path in doc["paths"].values() for key, op in path.items()
            if key in ("get", "post", "put", "delete", "patch")}

def real_name(op, spec):
    if op[0] == "op":
        return spec.get(op[1].lower())
    _, verb, table = op
    table = re.sub(r"^Db(?=[A-Z])|Filter$", "", table)
    for name in ([f"list{table}s", f"list{table}es", f"list{table[:-1]}ies", f"list{table}"] if verb == "list"
                 else [f"replace{table}s", f"update{table}"] if verb == "sync" else [f"{verb}{table}"]):
        if name.lower() in spec:
            return spec[name.lower()]
    return None

def title_of(cls, code, files):
    for body in code.designer.get(cls, []):
        m = re.search(r'\bthis\.Text\s*=\s*"((?:\\.|[^"\\])*)"', body)
        if m:
            return m.group(1).replace("\\r\\n", " ").replace('\\"', '"')
    for name in code.files[cls]:
        xaml = files.get(name[:-3]) if name.endswith(".xaml.cs") else None
        if xaml:
            m = re.search(r'<[\w:.]+\s[^>]*?\b(?:Text|Title)="([^"]*)"', xaml, re.S)
            if m:
                return m.group(1).replace("&amp;", "&")
    for body in code.bodies.get(cls, []):
        m = re.search(r'(?<![\w.])(?:this\.)?(?:Text|Title)\s*=\s*(?:Lans?\.g\(\w+\s*,\s*|Lang\.g\(\w+\s*,\s*)?"((?:\\.|[^"\\])*)"', body)
        if m:
            return m.group(1)
    return ""

def measures(cls, code, files):
    lines = sum(body.count("\n") for body in code.bodies.get(cls, []))
    designed = "\n".join(code.designer.get(cls, []))
    made = re.findall(r"=\s*new\s+(?:[\w.]+\.)?(\w+)\s*\(", designed)
    for name in code.files[cls]:
        if name.endswith(".xaml.cs") and name[:-3] in files:
            made += re.findall(r"<ui:(\w+)", files[name[:-3]])
    if not made:
        made = re.findall(r"=\s*new\s+(?:[\w.]+\.)?(\w+)\s*[({]", "\n".join(code.bodies.get(cls, [])))
    controls = [x for x in made if re.search(r"Button|Box|Grid|Label|Combo|Check|Radio|List|Tab|Date|Tree|Picture|Panel|Menu|Text|Valid|Group|Signature|Chart|Image", x)
                and x not in ("List", "ComponentResourceManager")]
    return lines, len(controls), sum(1 for x in controls if "Grid" in x)

# ------------------------------------------------------------------------------------------------ menu entries and buttons

HANDLER = re.compile(r"\bnew\s+((?:Form|Frm|Window)\w+)\s*[({]|\b((?:Form|Frm)\w+)\.(?:Show\w*|Open\w*)\(")

def opens(handler, bodies, known, depth=3):
    """The windows that a handler makes, through the methods of its own class."""
    found, level, seen = [], [handler] if handler else [], set()
    for _ in range(depth):
        following = []
        for name in level:
            if name in seen:
                continue
            seen.add(name)
            for body in bodies:
                for m in re.finditer(r"\b" + re.escape(name) + r"\s*\(([^{};()]*)\)\s*\{", body):
                    part = body[m.end() - 1:block_end(body, m.end() - 1)]
                    for a, b in HANDLER.findall(part):
                        if (a or b) in known and (a or b) not in found:
                            found.append(a or b)
                    following += re.findall(r"(?<![\w.])([A-Z]\w+)\s*\(", part)
                    following += re.findall(r"\bS_\w+", part)
        if found:
            break
        level = following
    return found[:4]

def clean(text):
    return text.replace("&&", "\0").replace("&", "").replace("\0", "&").strip()

def main_menu(code, known):
    bodies = code.bodies["FormOpenDental"]
    source = next(b for b in bodies if "LayoutMenuSetup(MenuItemOD" in b)
    label, parent, handler, order, rename = {}, {}, {}, [], {}
    methods = {}
    for m in re.finditer(r"private void (Layout\w*Menu\w*)\((?:MenuItemOD (\w+))?\)\s*\{", source):
        methods[m.group(1)] = (m.group(2), source[m.end() - 1:block_end(source, m.end() - 1)])
    def key(scope, name):
        return rename.get((scope, name), name if name.startswith("_") else f"{scope}.{name}")
    def walk(method):
        _, body = methods[method]
        pattern = re.compile(r'(\w+)\s*=\s*new MenuItemOD\(\s*"([^"]*)"\s*(?:,\s*(\w+))?\s*\)|(\w+)\.Add\(\s*(?:new MenuItemOD\(\s*)?"([^"]*)"\s*(?:,\s*(\w+))?\s*\)'
                             r'|(\w+)\.Add\((\w+)\)|(Layout\w*Menu\w*)\((\w+)\);')
        for m in pattern.finditer(body):
            if m.group(1):
                k = key(method, m.group(1))
                if k in label and label[k] != clean(m.group(2)):        # one name, two entries: which one shows depends on a setting
                    rename[(method, m.group(1))] = k = f"{k}#{m.start()}"
                label[k], handler[k] = clean(m.group(2)), m.group(3)
            elif m.group(4):
                k = f"{method}#{m.start()}"
                label[k], handler[k], parent[k] = clean(m.group(5)), m.group(6), key(method, m.group(4))
                order.append(k)
            elif m.group(7):
                k = key(method, m.group(8))
                parent[k] = key(method, m.group(7))
                order.append(k)
            elif m.group(9) in methods:
                rename[(m.group(9), methods[m.group(9)][0])] = key(method, m.group(10))
                walk(m.group(9))
    walk("LayoutMenu")
    rows, seen = [], set()
    for k in order:
        path, at = [], k
        while at in label:
            path.append(label[at])
            at = parent.get(at, "")
        place = " > ".join(reversed(path))
        if place in seen or k not in label:
            continue
        seen.add(place)
        is_group = any(p == k for p in parent.values())
        rows.append(("Main menu", place, "" if is_group else ", ".join(opens(handler.get(k) or "", bodies, known)), "group" if is_group else ""))
    return rows

MODULES = [("FormOpenDental", "Main toolbar"), ("ControlAppt", "Appointments"), ("ControlFamily", "Family"), ("ControlAccount", "Account"), ("ControlTreat", "Treatment Plan"),
           ("ControlChart", "Chart"), ("ControlImages", "Imaging"), ("ControlManage", "Manage")]

def other_entries(code, known):
    rows, seen = [], set()
    def add(where, kind, text, windows):
        text = clean(text)
        if text and (where, kind, text) not in seen:
            seen.add((where, kind, text))
            rows.append((f"{where}: {kind}" if where != "Main toolbar" else where, text, ", ".join(windows), ""))
    for cls, where in MODULES:
        bodies = code.bodies[cls]
        text = "\n".join(bodies)
        for m in re.finditer(r'new ODToolBarButton\(\s*(?:Lan\.g\([^,()]*(?:\([^()]*\))?[^,()]*,\s*)?"([^"]+)"\)?([^;]*);', text):
            handler = re.search(r"\b(\w+_Click)\b", m.group(2))
            tag = re.search(r'(?:"(\w+)"|TB\.(\w+))\s*\)+\s*$', m.group(2))
            windows = opens(handler.group(1), bodies, known) if handler else []
            if not windows and tag and tag.group(1):
                case = re.search(r'case\s+"' + re.escape(tag.group(1)) + r'"\s*:\s*(?:this\.)?(\w+)\s*\(', text)
                windows = opens(case.group(1), bodies, known) if case else []
            add(where, "toolbar", m.group(1), windows)
        designed = "\n".join(code.designer[cls])
        names = dict(re.findall(r'this\.(\w+)\.Text\s*=\s*"((?:\\.|[^"\\])*)"', designed))
        used = collections.Counter(re.findall(r"\.(?:Click|MouseDown)\s*\+=\s*(?:new [\w.]+\()?\s*(?:this\.)?(\w+)", designed))
        for name, caption in names.items():
            click = re.search(r"this\." + name + r"\.(?:Click|MouseDown)\s*\+=\s*(?:new [\w.]+\()?\s*(?:this\.)?(\w+)", designed)
            made = re.search(r"this\." + name + r"\s*=\s*new\s+(?:[\w.]+\.)?(\w+)", designed)
            if not click or not made:
                continue
            handler = click.group(1) if used[click.group(1)] == 1 else ""       # one handler for many entries says nothing of each
            if "Menu" in made.group(1):
                add(where, "context menu", caption, opens(handler, bodies, known))
            elif "Button" in made.group(1) and cls != "FormOpenDental":
                add(where, "button", caption, opens(handler, bodies, known))
        for m in re.finditer(r'\b(?:\w*[mM]enu\w*)\.(?:MenuItems|Items|DropDownItems)\.Add\(\s*(?:new (?:ToolStripMenuItem|MenuItem)\(\s*)?(?:Lan\.g\([^,()]*,\s*)?"([^"]+)"\)?([^;]*);'
                             r'|new (?:ToolStripMenuItem|MenuItem)\(\s*(?:Lan\.g\([^,()]*,\s*)?"([^"]+)"\)?([^;]*);', text):
            caption, rest = (m.group(1), m.group(2)) if m.group(1) else (m.group(3), m.group(4))
            handler = re.search(r"\b(\w+_Click)\b", rest or "")
            if caption != "-":
                add(where, "context menu", caption, opens(handler.group(1), bodies, known) if handler else [])
        for m in re.finditer(r'\b(toolBar\w*|[cC]ontextMenu\w*|menu\w+)\.Add\(\s*(?:new (?:[\w.]+\.)?MenuItem\(\s*)?(?:Lan\.g\([^,()]*,\s*)?"([^"]+)"\)?([^;]*);', text):
            handler = re.search(r"\b(ToolBar\w+|\w+_Click)\b", m.group(3))
            add(where, "toolbar" if m.group(1).startswith("toolBar") else "context menu", m.group(2), opens(handler.group(1), bodies, known) if handler else [])
    return rows

def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--program", required=True, type=Path)
    parser.add_argument("--spec", required=True, type=Path)
    parser.add_argument("--ref", default="origin/main")
    parser.add_argument("--spec-ref", default="origin/main")
    parser.add_argument("--out", type=Path, default=Path(__file__).resolve().parent.parent / "docs" / "inventory")
    args = parser.parse_args()
    files = read_source(args.program, args.ref)
    spec = spec_names(args.spec, args.spec_ref)
    code = read_classes(files)
    kinds = {cls: kind_of(cls, code) for cls in code.files}
    shown = {cls: kind for cls, kind in kinds.items() if kind}
    table = methods_of(code)
    words = {cls: set(re.findall(r"\bnew\s+(?:[\w.]+\.)?(\w+)\b", "\n".join(b + d for b, d in [("\n".join(code.bodies[cls]), "\n".join(code.designer.get(cls, [])))]))) for cls in list(code.files)}
    made_by = collections.Counter()
    for cls, made in words.items():
        for name in made:
            if name in shown and name != cls:
                made_by[name] += 1
    for name, text in files.items():                                     # controls and frames named in XAML
        if name.endswith(".xaml"):
            for control in set(re.findall(r"<\w+:(\w+)", text)):
                if control in shown:
                    made_by[control] += 1
    reached = {cls: operations(cls, table, shown) for cls in shown}
    args.out.mkdir(parents=True, exist_ok=True)
    missing = collections.Counter()
    rows = []
    for cls in sorted(shown):
        names = {}
        for op, depth in reached[cls].items():
            name = real_name(op, spec)
            if name:
                names[name] = min(depth, names.get(name, 99))
            else:
                missing[" ".join(op[1:])] += 1
        lines, controls, grids = measures(cls, code, files)
        folder = min(code.files[cls], key=lambda x: (x.lower().endswith(".designer.cs"), not x.endswith((f"/{cls}.cs", f"/{cls}.xaml.cs")), x))
        rows.append([cls, shown[cls], title_of(cls, code, files), folder, lines, controls, grids, made_by[cls],
                     " ".join(f"{n}:{d}" for n, d in sorted(names.items(), key=lambda x: (x[1], x[0]))), code.summary.get(cls, "")[:300]])
    head = "Class Kind Title File Lines Controls Grids OpenedFrom Operations Summary".split()
    with open(args.out / "derived-windows.tsv", "w", encoding="utf-8", newline="\n") as f:
        for row in [head] + rows:
            f.write("\t".join(" ".join(str(x).split()) for x in row) + "\n")
    entries = main_menu(code, shown) + other_entries(code, shown)
    with open(args.out / "derived-entries.tsv", "w", encoding="utf-8", newline="\n") as f:
        for row in [("Place", "Entry", "Opens", "Note")] + entries:
            f.write("\t".join(" ".join(str(x).split()) for x in row) + "\n")
    commit = git(args.program, "rev-parse", args.ref).decode().strip()
    spec_commit = git(args.spec, "rev-parse", args.spec_ref).decode().strip()
    count = collections.Counter(r[1] for r in rows)
    print(json.dumps({"program": commit, "specification": spec_commit, "operations": len(spec), "windows": count["window"], "controls": count["control"],
                      "windows with operations": sum(1 for r in rows if r[1] == "window" and r[8]), "entries": len(entries),
                      "operations reached": len({x.rsplit(":", 1)[0] for r in rows for x in r[8].split()}), "names not in the specification": dict(missing.most_common(15))}, indent=2))

if __name__ == "__main__":
    main()
