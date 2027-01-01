#!/usr/bin/env python3
"""Makes web/src/app/permissions.data.ts: each permission's name in the program and the words for it that staff see in the Windows app's
security window. So a button can say what is missing, and a wrong name doesn't compile. And web/src/modules/setup/security/tree.data.ts:
the tree of that window, the explanations that some have there, and which permissions can have a limit by date.

Run: python3 tools/permissions.py [--windows ../OpenPMS-Dental]
"""
import argparse
import json
import re
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SOURCE = "origin/main:OpenPmsDentalBusiness/TableTypes/GroupPermission.cs"
TREE = "origin/main:OpenPmsDental/User Controls/UserControlSecurityTree.cs"
DATES = "origin/main:OpenPmsDentalBusiness/Data Interface/GroupPermissions.cs"
TREE_HEAD = """// SPDX-License-Identifier: AGPL-3.0-or-later
// Made by tools/permissions.py from the Windows app. Never edit it here.

/** Each line one step deeper than the one it belongs to. In quotes a heading, otherwise a permission. */
"""
HEAD = """// SPDX-License-Identifier: AGPL-3.0-or-later
// Made by tools/permissions.py from the Windows app. Never edit it here.

/** Each permission and its words in the security window, without the explanation that some have there. */
export const permissions = {
"""


def words(name, text):
    """"Appointment Move. Dragging, sending to ..." is "Appointment Move"."""
    if not text:
        return name
    return re.split(r"\. | - | \(", text, maxsplit=1)[0] if len(text) > 45 else text


def tree(code):
    """The nodes as they are put together: node=SetNode(...), node2=SetNode(...), ..., each added to the one before."""
    code = code.split("void FillTreePermissionsInitial()", 1)[1].split("ExpandAll()", 1)[0]
    lines = []
    for name, text, permission in re.findall(r'(node\d?)=SetNode\((?:"([^"]*)"|EnumPermType\.(\w+))\)', code):
        lines.append("  " * (int(name[4:] or 1) - 1) + (permission or json.dumps(text)))
    return lines


def main():
    options = argparse.ArgumentParser()
    options.add_argument("--windows", default=str(ROOT.parent / "OpenPMS-Dental"))
    windows = options.parse_args().windows

    def read(source):
        return subprocess.run(["git", "-C", windows, "show", source], capture_output=True, check=True).stdout.decode("utf-8-sig")

    code = read(SOURCE)
    lines, text, is_reserved, abouts = [], None, False, []
    for line in code.split("enum EnumPermType {", 1)[1].split("\n}", 1)[0].splitlines():
        line = line.strip()
        if line == "}":
            break
        if found := re.fullmatch(r'\[Description\("(.*)"\)\]', line):
            text = found[1]
        elif line.startswith("[") and "ODHQ" in line:
            is_reserved = True
        elif found := re.match(r"(\w+)\s*(?:=\s*\d+)?\s*,?\s*(?://.*)?$", line):
            # Those reserved for Open Dental's own office, and the two that nothing uses any more, can't be granted.
            if not is_reserved and found[1] != "None" and not found[1].endswith("UserOld"):
                short = words(found[1], text)
                lines.append(f"  {found[1]}: {json.dumps(short, ensure_ascii=False)},\n")
                about = (text or "")[len(short):].strip(" .-")
                if text and about:
                    about = about[1:-1] if about.startswith("(") and about.endswith(")") else about
                    abouts.append(f"  {found[1]}: {json.dumps(about, ensure_ascii=False)},\n")
            text, is_reserved = None, False
    (ROOT / "web/src/app/permissions.data.ts").write_text(HEAD + "".join(lines) + "} as const;\n", encoding="utf-8")
    nodes = tree(read(TREE))
    dated = re.findall(r"EnumPermType\.(\w+)", read(DATES).split("bool PermTakesDates(", 1)[1].split("return true", 1)[0])
    (ROOT / "web/src/modules/setup/security/tree.data.ts").write_text(
        TREE_HEAD + "export const treeText = `\n" + "\n".join(nodes) + "\n`;\n\n"
        + "/** They can go for what is newer than a date or so many days only. */\nexport const datedText =\n  \"" + " ".join(dated) + "\";\n\n"
        + "/** What the window says behind the name of some. */\nexport const abouts: Readonly<Record<string, string>> = {\n" + "".join(abouts) + "};\n",
        encoding="utf-8",
    )
    print(len(lines), "permissions,", len(nodes), "lines in the tree")


if __name__ == "__main__":
    main()
