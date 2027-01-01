#!/usr/bin/env python3
"""Tests of reached.py: a test file that a change reaches has to be named, whatever way the change takes to it.

Run: python3 tools/test_reached.py
"""
import unittest

from reached import UNCLEAR, Sources, reached

FILES = {
    "web/vite.config.ts": "",
    "web/package-lock.json": "",
    "web/src/app/tests.ts": 'import "./clock";',
    "web/src/app/tests-unit.ts": "",
    "web/src/app/clock.ts": "",
    "web/src/app/built.ts": 'import.meta.glob(["../modules/*/pages/*.tsx", "!../modules/*/pages/*.test.tsx"]);',
    "web/src/app/open.ts": 'import { pages } from "./built";',
    "web/src/modules/a/rules.ts": 'export { cents } from "./cents";',
    "web/src/modules/a/cents.ts": "",
    "web/src/modules/a/rules.test.ts": 'import { cents } from "./rules";',
    "web/src/modules/a/cases.json": "{}",
    "web/src/modules/a/cases.test.ts": 'const cases = readFileSync("src/modules/a/cases.json", "utf8");',
    "web/src/modules/a/other.test.ts": "const text = readFileSync(where(), 'utf8');",
    "web/src/modules/a/pages/a.tsx": "const Late = lazy(() => import(\"../Late\"));\nimport \"./a.module.css\";",
    "web/src/modules/a/pages/a.module.css": "",
    "web/src/modules/a/Late.tsx": "",
    "web/src/modules/a/pages/a.test.tsx": 'import { open } from "../../../app/open";',
    "web/src/modules/b/pages/b.tsx": "",
    "web/src/modules/b/made-up/answers.mjs": "",
    "web/dev/world.mjs": '// Reads only: src/modules/**/made-up/answers.mjs\nconst all = readdirSync(new URL("../src/modules/", here));',
    "web/src/modules/a/world.test.ts": 'import "../../../dev/world.mjs";',
}
A = "web/src/modules/a/"


def who(*changed, files=FILES, loads=None, come_or_gone=()):
    sources = Sources(files, lambda name: files[name], loads)
    return {test.removeprefix(A) for test in reached(sources, set(changed), set(come_or_gone))} - {"other.test.ts"}


class Reached(unittest.TestCase):
    def test_by_what_it_imports_to_the_end(self):
        self.assertEqual(who(A + "cents.ts"), {"rules.test.ts"})
        self.assertEqual(who(A + "Late.tsx"), {"pages/a.test.tsx"})
        self.assertEqual(who(A + "rules.test.ts"), {"rules.test.ts"})

    def test_by_a_path_that_stands_in_the_source(self):
        self.assertEqual(who(A + "cases.json"), {"cases.test.ts"})

    def test_of_a_folder_only_what_the_source_says_that_it_reads(self):
        self.assertEqual(who("web/src/modules/b/made-up/answers.mjs"), {"world.test.ts"})
        self.assertEqual(who("web/src/modules/b/pages/b.tsx"), {"pages/a.test.tsx"})
        gone = "web/src/modules/c/made-up/answers.mjs"
        self.assertIn("world.test.ts", who(gone, come_or_gone=[gone]))
        silent = {**FILES, "web/dev/world.mjs": FILES["web/dev/world.mjs"].split("\n")[1]}
        self.assertIn("world.test.ts", who("web/src/modules/b/pages/b.tsx", files=silent))

    def test_what_cannot_be_told_is_reached_by_everything(self):
        sources = Sources(FILES, lambda name: FILES[name])
        self.assertIn(UNCLEAR, sources.all_of(A + "other.test.ts"))
        self.assertIn(A + "other.test.ts", reached(sources, {"README.md"}))

    def test_by_what_runs_before_it_and_how(self):
        self.assertEqual(who("web/src/app/clock.ts"), {"pages/a.test.tsx"})
        self.assertEqual(who("web/package-lock.json"), {"rules.test.ts", "cases.test.ts", "world.test.ts", "pages/a.test.tsx"})
        self.assertEqual(who("docs/plan.md"), set())

    def test_by_a_page_that_it_could_open(self):
        self.assertEqual(who("web/src/modules/b/pages/b.tsx"), {"pages/a.test.tsx"})

    def test_with_a_record_only_what_was_loaded(self):
        names = {A + "pages/a.test.tsx", A + "pages/a.tsx", "web/src/app/open.ts", "web/src/app/built.ts", "node:fs"}
        loads = {A + "pages/a.test.tsx": names}
        self.assertEqual(who("web/src/modules/b/pages/b.tsx", loads=loads), set())
        self.assertEqual(who(A + "pages/a.tsx", loads=loads), {"pages/a.test.tsx"})
        self.assertEqual(who(A + "pages/a.module.css", loads=loads), {"pages/a.test.tsx"})
        # A page that comes or goes is another list of what can be opened.
        more = {**FILES, "web/src/modules/c/pages/c.tsx": ""}
        new = "web/src/modules/c/pages/c.tsx"
        self.assertEqual(who(new, files=more, loads=loads, come_or_gone=[new]), {"pages/a.test.tsx"})
        self.assertEqual(who(new, loads=loads, come_or_gone=[new]), {"pages/a.test.tsx"})

    def test_a_record_that_names_what_is_gone_counts_no_more(self):
        loads = {A + "pages/a.test.tsx": {A + "pages/a.test.tsx", "web/src/app/gone.ts"}}
        self.assertEqual(who(A + "Late.tsx", loads=loads), {"pages/a.test.tsx"})


if __name__ == "__main__":
    unittest.main()
