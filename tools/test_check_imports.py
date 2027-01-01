#!/usr/bin/env python3
"""Tests of the rules in check_imports.py that stand on their words alone.

Run: python3 tools/test_check_imports.py
"""
import unittest

from check_imports import markup_faults


class Markup(unittest.TestCase):
    def test_nobody_else_makes_markup(self):
        for line in (
            'const read = new DOMParser().parseFromString(text, "application/xml");',
            "box.innerHTML = text;",
            'box.insertAdjacentHTML("beforeend", text);',
            'trustedTypes.createPolicy("another", rules);',
            "return <p dangerouslySetInnerHTML={{ __html: text }} />;",
            "return <iframe srcDoc={text} />;",
            "document.write(text);",
        ):
            with self.subTest(line):
                self.assertEqual(len(markup_faults("modules/setup/x.ts", "// first\n" + line)), 1)

    def test_the_two_places_and_only_what_each_needs(self):
        self.assertEqual(markup_faults("app/xml.ts", 'createPolicy("read-xml");\nnew DOMParser();'), [])
        self.assertEqual(markup_faults("ui/image-viewer/useFiltered.ts", 'createPolicy("filter-worker");'), [])
        self.assertEqual(len(markup_faults("ui/image-viewer/useFiltered.ts", "new DOMParser();")), 1)
        self.assertEqual(len(markup_faults("app/xml.ts", "box.innerHTML = text;")), 1)

    def test_a_comment_does_nothing(self):
        self.assertEqual(markup_faults("app/other.ts", "// never innerHTML\n * nor DOMParser"), [])


if __name__ == "__main__":
    unittest.main()
