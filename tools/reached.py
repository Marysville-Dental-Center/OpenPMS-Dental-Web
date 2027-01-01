#!/usr/bin/env python3
"""Which test files a change reaches, and a key for the result of each.

A test file reaches what it imports, and what that imports, to the end; what is read by a path that stands in the source; and what runs before every test.
Nothing else can change its result. So after a change only the test files that reach a changed file have to run, and the result of a run counts for every
commit in which a test file has the same key: a checksum over the contents of all that it reaches, the packages and the version of Node.

What can't be told counts as reached: a file that reads files by a path which doesn't stand in the source is reached by every change.

By its imports alone nearly every page's test reaches nearly every page, as app/built.ts can open them all. A run with `LOADS=<file> npx vitest run` writes
down what each page's test has really loaded. With `--loads <file>` that counts in the place of the imports: as long as none of these files changes, and no
page comes or goes, the test does the same. A test without a record there, or whose record isn't of a green run, goes by its imports.

  python3 tools/reached.py --since origin/main     the test files that the changes since there reach, also those not committed yet
  python3 tools/reached.py --since origin/main --unit | --page     of one suite
  python3 tools/reached.py --keys                  every test file with its key
  python3 tools/reached.py --why FILE --since REF  through which files a change gets to that test file, by the imports
"""
import argparse
import hashlib
import json
import posixpath
import re
import subprocess
import sys
from pathlib import Path, PurePosixPath

ROOT = Path(__file__).resolve().parent.parent
TEST = re.compile(r"\.(test|spec)\.[cm]?[jt]sx?$")
CODE = re.compile(r"\.[cm]?[jt]sx?$")
# Every way to name another module: from "x", import "x", import("x"), vi.mock("x").
IMPORT = re.compile(r"""(?:\bfrom\s*|\bimport\s*\(?\s*|\bvi\.(?:mock|doMock|importActual)\s*(?:<[^>]*>)?\s*\(\s*(?:import\s*\(\s*)?)["']([^"'\n]+)["']""")
GLOB = re.compile(r"import\.meta\.glob\(\s*(\[[^\]]*\]|[\"'][^\"']+[\"'])", re.S)
TEXT = re.compile(r"""["'`]((?:\.{1,2}/|src/|dev/|public/)[^"'`\n]*)["'`]""")
READS = re.compile(r"\b(readFileSync|readdirSync|createReadStream|execFileSync|spawnSync)\s*\(|from \"node:fs/promises\"")
# In a source that reads a folder: which files of it, as a pattern from web/. Without such a line all files of the folder count.
ONLY = re.compile(r"(?://|#|\*) Reads only: (\S+)")
# What every test stands on, by suite: what runs before it, and how it is run. Of the last only the files themselves: what vite.config.ts imports is for
# the development server.
BEFORE = {"unit": ["web/src/app/tests-unit.ts"], "page": ["web/src/app/tests.ts"]}
HOW = ["web/vite.config.ts", "web/package-lock.json"]
ENDS = ("", ".ts", ".tsx", ".mjs", ".js", ".d.mts", "/index.ts", "/index.tsx")
UNCLEAR = "?"
# Before the name of a file that opens others by a pattern: which others there are.
LIST = "list of "


def git(*words):
    return subprocess.run(["git", "-C", str(ROOT), *words], capture_output=True, text=True, check=True).stdout


def suite(file):
    return "unit" if file.endswith(".test.ts") else "page"


class Sources:
    def __init__(self, files, read, loads=None):
        self.files, self.read, self.direct, self.loads = frozenset(files), read, {}, loads or {}
        self.folders, self.lists, self.reach = {}, {}, {}
        for file in self.files:
            for at in PurePosixPath(file).parents:
                self.folders.setdefault(str(at), set()).add(file)

    def file(self, base, name):
        """The file that an import means; None for a package."""
        if not name.startswith("."):
            return None
        at = posixpath.normpath(posixpath.join(posixpath.dirname(base), name.split("?")[0]))
        return next((at + end for end in ENDS if at + end in self.files), at)

    def matches(self, base, patterns, of=None):
        """Which of the files (`of`, or all) the patterns of `base` mean, in their order: one with "!" takes away."""
        found = set()
        for pattern in re.findall(r"[\"']([^\"']+)[\"']", patterns):
            at = posixpath.normpath(posixpath.join(posixpath.dirname(base), pattern.lstrip("!")))
            rule = re.compile(re.escape(at).replace(r"\*\*/", "(?:.*/)?").replace(r"\*", "[^/]*"))
            hits = {f for f in (self.files if of is None else of) if rule.fullmatch(f)}
            found = found - hits if pattern.startswith("!") else found | hits
        return found

    def may_match(self, base, files):
        """Whether one of these files, there or gone, is one that the patterns of `base` mean."""
        text = self.read(base)
        return bool(self.only(text, files)) or any(self.matches(base, patterns, files) for patterns in GLOB.findall(text))

    def only(self, text, of=None):
        """Which files a source says that it reads, where it reads a folder; None when it says nothing."""
        patterns = ONLY.findall(text)
        return self.matches("web/x", " ".join(f'"{one}"' for one in patterns), of) if patterns else None

    def named(self, base, text):
        """Files and folders whose path stands in the source, as seen from web/ or from the file."""
        found, only = set(), self.only(text)
        for path in TEXT.findall(text):
            path = path.split("?")[0].split("${")[0].rstrip("/")
            for start in ("web", posixpath.dirname(base)):
                at = posixpath.normpath(posixpath.join(start, path))
                if at in self.files:
                    found.add(at)
                elif at in self.folders and at not in ("web", "web/src", "."):
                    found |= self.folders[at] if only is None else only
        return found

    def of(self, file):
        """What a file reaches by itself."""
        if file in self.direct:
            return self.direct[file]
        found = set()
        if CODE.search(file) and file in self.files and file not in HOW:
            text = self.read(file)
            for name in IMPORT.findall(text):
                to = self.file(file, name)
                # An import of a file that isn't there can't be told; a generated one is such a file.
                if to:
                    found.add(to if to in self.files else UNCLEAR)
            for patterns in GLOB.findall(text):
                found |= self.matches(file, patterns)
            if READS.search(text):
                found |= self.named(file, text) or {UNCLEAR}
        self.direct[file] = found - {file}
        return self.direct[file]

    def loaded(self, test):
        """What the test file reaches by the record of its last green run; None without one."""
        names = self.loads.get(test)
        if names is None or test not in names:
            return None
        found = {test, *BEFORE[suite(test)], *HOW}
        for file in names:
            # A name of Node's own.
            if ":" in file:
                continue
            if file not in self.files:
                return None
            found.add(file)
            if not CODE.search(file):
                continue
            text = self.read(file)
            # A picture or a style is loaded by no code, and a file is read by its path.
            found |= {to for name in IMPORT.findall(text) if (to := self.file(file, name)) and not CODE.search(to)}
            if READS.search(text):
                found |= self.named(file, text) or {UNCLEAR}
            for patterns in GLOB.findall(text):
                # Of the pages that could be opened only which there are; the contents of those that were are in the record.
                found.add(LIST + file)
                self.lists[LIST + file] = sorted(self.matches(file, patterns) | set(self.lists.get(LIST + file, ())))
        return found

    def all_of(self, test):
        """All that a test file reaches, itself too."""
        if test not in self.reach:
            self.reach[test] = self.find_all_of(test)
        return self.reach[test]

    def find_all_of(self, test):
        if (found := self.loaded(test)) is not None:
            return found
        seen, left = {test}, [test, *BEFORE[suite(test)], *HOW]
        seen.update(left)
        while left:
            for to in self.of(left.pop()):
                if to not in seen:
                    seen.add(to)
                    if to != UNCLEAR:
                        left.append(to)
        return seen

    def tests(self):
        return sorted(f for f in self.files if f.startswith("web/src/") and TEST.search(f))

    def way(self, test, changed):
        """One way from a test file to a changed one."""
        left, came = [test, *BEFORE[suite(test)], *HOW], {test: None}
        for one in left:
            came.setdefault(one, test)
        for at in left:
            if at in changed or at == UNCLEAR:
                way = [at]
                while came.get(way[-1]):
                    way.append(came[way[-1]])
                return way[::-1]
            for to in sorted(self.of(at)):
                if to not in came:
                    came[to] = at
                    left.append(to)
        return []


def present(loads=None):
    files = git("ls-files", "-co", "--exclude-standard").split("\n")
    there = [f for f in files if f and (ROOT / f).is_file()]
    texts = {}

    def read(file):
        if file not in texts:
            texts[file] = (ROOT / file).read_text(encoding="utf-8", errors="replace")
        return texts[file]

    return Sources(there, read, loads)


def records(path):
    """What each page's test has loaded, by the last line of each: {test: files}; only of green ones."""
    found = {}
    for line in Path(path).read_text(encoding="utf-8").splitlines():
        one = json.loads(line)
        names = one.get("loaded") if one["isGreen"] else None
        found[f"web/{one['test']}"] = names and {n if ":" in n else posixpath.normpath(f"web/{n}") for n in names}
    return {test: names for test, names in found.items() if names}


def changed_since(ref):
    base = git("merge-base", ref, "HEAD").strip()
    return {f for f in (git("diff", "--name-only", "--no-renames", base) + git("ls-files", "-o", "--exclude-standard")).split("\n") if f}


def reached(sources, changed, come_or_gone=frozenset()):
    """The test files that one of the changed files can change. One that is gone was imported by a file that has changed too, or by nobody; but a page that
    came or went changes what can be opened (`come_or_gone`)."""
    found = []
    opens = {f for f in sources.files if come_or_gone and CODE.search(f) and f not in HOW and sources.may_match(f, come_or_gone)}
    opens |= {LIST + file for file in opens}
    for test in sources.tests():
        all_of = sources.all_of(test)
        if all_of & changed or UNCLEAR in all_of or all_of & opens:
            found.append(test)
    return found


def contents():
    """What git calls the content of each file, as it is here now: the same on every computer, whatever its line ends."""
    sums = {}
    for line in git("ls-files", "-s").split("\n"):
        if line:
            what, file = line.split("\t", 1)
            sums[file] = what.split(" ")[1]
    other = [f for f in (git("diff", "--name-only") + git("ls-files", "-o", "--exclude-standard")).split("\n") if f and (ROOT / f).is_file()]
    if other:
        sums.update(zip(other, git("hash-object", "--", *other).split("\n")))
    return sums


def keys(sources, node, sums):
    """A key for each test file. `node`: its version as `v22.1.0`, of which the first number counts."""
    for test in sources.tests():
        all_of = sources.all_of(test)
        whole = hashlib.sha256(f"node {node.split('.')[0]}\n".encode())
        for file in sorted(all_of - {UNCLEAR}):
            what = " ".join(sources.lists[file]) if file.startswith(LIST) else sums[file]
            whole.update(f"{file} {what}\n".encode())
        # What can't be told has no key, and so no result that counts elsewhere.
        yield test, None if UNCLEAR in all_of else whole.hexdigest()


def main():
    # The names go on to another program: no Windows line ends.
    sys.stdout.reconfigure(newline="\n", encoding="utf-8")
    args = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    args.add_argument("--since")
    args.add_argument("--keys", action="store_true")
    args.add_argument("--unit", action="store_true")
    args.add_argument("--page", action="store_true")
    args.add_argument("--why")
    args.add_argument("--loads")
    args = args.parse_args()
    sources = present(records(args.loads) if args.loads else None)
    if len(sources.tests()) < 100:
        sys.exit("reached.py: hardly any test file was found: this looks at the wrong place")
    if args.keys:
        node = subprocess.run(["node", "--version"], capture_output=True, text=True, check=True).stdout.strip()
        for test, key in keys(sources, node, contents()):
            print(f"{test.removeprefix('web/')}\t{key or '-'}")
        return
    if not args.since:
        sys.exit(__doc__)
    changed = changed_since(args.since)
    if args.why:
        print("\n  ".join(sources.way(f"web/{args.why.removeprefix('web/')}", changed)) or "No change gets there.")
        return
    there = set(git("ls-tree", "-r", "--name-only", git("merge-base", args.since, "HEAD").strip()).split("\n"))
    for test in reached(sources, changed, changed - (there & sources.files)):
        if (args.unit, args.page) in ((False, False), (suite(test) == "unit", suite(test) == "page")):
            print(test.removeprefix("web/"))


if __name__ == "__main__":
    main()
