#!/usr/bin/env python3
"""Writes the license texts of all that is compiled into the web server and built into its page, for a package that is given to others.

  python3 tools/licences.py FILE

Fails on a library that names no license and has no text of one. Whether a license fits is checked elsewhere: `cargo deny` for Rust, and
docs/decisions.md for the page. Rust's own library is named with its license; its text is the one of the crates under MIT or Apache-2.0.
"""
import json
import re
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
TARGET = "x86_64-unknown-linux-gnu"
A_TEXT = re.compile(r"^(li[cs]en[cs]e|copying|copyright|notice|unlicense)", re.I)


def texts(folder):
    return sorted(one for one in folder.iterdir() if one.is_file() and A_TEXT.match(one.name) and one.suffix not in {".rs", ".js", ".ts", ".json"})


def crates():
    """What is compiled into the program, and nothing that only its build or its tests need."""
    command = ["cargo", "metadata", "--locked", "--format-version", "1", "--filter-platform", TARGET, "--features", "web-server/kerberos"]
    all_ = json.loads(subprocess.run(command, cwd=ROOT, check=True, capture_output=True, text=True).stdout)
    package = {one["id"]: one for one in all_["packages"]}
    nodes = {one["id"]: one for one in all_["resolve"]["nodes"]}
    waiting = [one["id"] for one in all_["packages"] if one["name"] == "web-server"]
    seen = set()
    while waiting:
        at = waiting.pop()
        if at in seen:
            continue
        seen.add(at)
        waiting += [dep["pkg"] for dep in nodes[at]["deps"] if any(kind["kind"] is None for kind in dep["dep_kinds"])]
    for one in sorted((package[at] for at in seen), key=lambda one: (one["name"], one["version"])):
        if one["source"]:
            yield f"{one['name']} {one['version']}", one["license"], Path(one["manifest_path"]).parent


def page():
    """What the page is built from: the packages that package.json names for it, with all that they need."""
    lock = json.loads((ROOT / "web/package-lock.json").read_text(encoding="utf-8"))["packages"]
    for path, one in sorted(lock.items()):
        if path and not one.get("dev") and not one.get("optional") and (ROOT / "web" / path).is_dir():
            yield f"{path.rpartition('node_modules/')[2]} {one['version']}", one.get("license"), ROOT / "web" / path


def main():
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    parts, missing = [], []
    for name, license_, folder in [*crates(), *page()]:
        found = texts(folder)
        if not license_ and not found:
            missing.append(name)
        said = "\n\n".join(one.read_text(encoding="utf-8", errors="replace").strip() for one in found)
        parts.append(f"{'=' * 100}\n{name}\nLicense: {license_ or 'see below'}\n\n{said or 'The package has no text of its own; its license is named above.'}\n")
    if missing:
        sys.exit("No license is named: " + ", ".join(missing))
    own = "Rust's standard library: MIT OR Apache-2.0, the Rust project's contributors.\n"
    out = Path(sys.argv[1])
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text("What others have made and this program contains. Its own license stands in LICENSE and NOTICE.\n" + own + "\n" + "\n".join(parts), encoding="utf-8")
    print(f"{len(parts)} libraries")


if __name__ == "__main__":
    main()
