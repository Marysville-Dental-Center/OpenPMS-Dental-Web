#!/usr/bin/env python3
"""Makes web/src/app/permissions.data.ts: each permission's name in the program and the words for it that staff see in the Windows app's
security window. So a button can say what is missing, and a wrong name doesn't compile.

Run: python3 tools/permissions.py [--windows ../OpenPMS-Dental]
"""
import argparse
import json
import re
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SOURCE = "origin/main:OpenPmsDentalBusiness/TableTypes/GroupPermission.cs"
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


def main():
    options = argparse.ArgumentParser()
    options.add_argument("--windows", default=str(ROOT.parent / "OpenPMS-Dental"))
    code = subprocess.run(["git", "-C", options.parse_args().windows, "show", SOURCE], capture_output=True, check=True).stdout.decode("utf-8-sig")
    lines, text, is_reserved = [], None, False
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
                lines.append(f"  {found[1]}: {json.dumps(words(found[1], text), ensure_ascii=False)},\n")
            text, is_reserved = None, False
    (ROOT / "web/src/app/permissions.data.ts").write_text(HEAD + "".join(lines) + "} as const;\n", encoding="utf-8")
    print(len(lines), "permissions")


if __name__ == "__main__":
    main()
