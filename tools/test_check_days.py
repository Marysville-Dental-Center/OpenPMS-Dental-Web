#!/usr/bin/env python3
"""Tests of check_days.py.

Run: python3 tools/test_check_days.py
"""
import unittest

from check_days import day_faults


def faults(text, name="modules/setup/x.tsx", **others):
    return day_faults({name: text, **{key.replace("__", "/") + ".ts": other for key, other in others.items()}})


class Days(unittest.TestCase):
    def test_a_field_in_utc_is_not_cut(self):
        for line in (
            "const text = shortDate(one.DateTimeStarted.slice(0, 10));",
            "const text = shortDate((one.DateTimeResult ?? one.DateTimeStarted)?.slice(0, 10));",
            "const text = shortDate((run.EndedAt ?? '').substring(0, 10));",
            "const time = NotAfter.slice(11, 16);",
            'const [day] = ExpiresAt.split("T");',
            "const isToday = share.DateTimeShared.startsWith(today);",
        ):
            with self.subTest(line):
                self.assertTrue(faults("// first\n" + line)[0].startswith("modules/setup/x.tsx:2: "))

    def test_a_name_that_was_given_one(self):
        self.assertEqual(len(faults("const last = all.map((one) => one.DateTimeLastLook ?? '').at(-1);\nshow(last.slice(0, 10));")), 1)
        self.assertEqual(len(faults("const day = row.open ? row.open.StartedAt : row.of.OrderDate;\nshow(day.slice(0, 10));")), 1)
        self.assertEqual(faults("const last = one.ProcDate;\nshow(last.slice(0, 10));"), [])

    def test_a_function_that_cuts_what_it_is_given(self):
        here = "const day = (time: string) => shortDate(time.slice(0, 10));\n"
        self.assertEqual(len(faults(here + "show(day(one.NotAfter));")), 1)
        self.assertEqual(faults(here + "show(day(one.AptDateTime));"), [])
        there = "export function dayOf(time: string | null): Day {\n  return time?.slice(0, 10) ?? '';\n}\n"
        self.assertEqual(len(faults('import { dayOf } from "./words";\nshow(dayOf(one.NotAfter));', modules__setup__words=there)), 1)
        self.assertEqual(len(faults('import * as words from "./words";\nshow(words.dayOf(one.NotAfter));', modules__setup__words=there)), 1)
        pattern = 'const text = (time: string) => /^(\\d{4}-\\d\\d-\\d\\d)T(\\d\\d):(\\d\\d)/.exec(time ?? "")?.[1];\n'
        self.assertEqual(len(faults(pattern + "show(text(one.NotAfter));")), 1)

    def test_a_function_that_gives_one(self):
        there = "export const startedAt = (row: Row): string => row.of.DateTimeStarted ?? '';\n"
        self.assertEqual(
            len(faults('import * as rows from "./list";\nconst day = rows.startedAt(row).slice(0, 10);', modules__setup__list=there)), 1
        )

    def test_what_is_right(self):
        for line in (
            "const text = shortDate(inPractice(one.DateTimeStarted).day);",
            "const day = one.AptDateTime?.slice(0, 10);",
            "// one.DateTimeStarted.slice(0, 10) is the day in UTC",
            "const local = timeAt(inPractice(one.DateTimeRead).day, 0);\nshow(local.slice(0, 10));",
        ):
            with self.subTest(line):
                self.assertEqual(faults(line), [])
        zoned = "function momentOf(time: string) {\n  if (time.endsWith(\"Z\")) return zoned(time);\n  return time.slice(0, 10);\n}\n"
        self.assertEqual(faults(zoned + "show(momentOf(one.DateTimeStarted));"), [])

    def test_no_day_from_this_moment_in_utc(self):
        line = "const today = new Date().toISOString().slice(0, 10);"
        self.assertEqual(len(faults(line)), 1)
        self.assertEqual(faults(line, "ui/dates.ts"), [])

    def test_a_place_that_may(self):
        line = "const day = (row) => row.DateTime?.slice(0, 10);"
        self.assertEqual(faults(line, "modules/account/data.ts"), [])
        self.assertEqual(len(faults(line, "modules/account/other.ts")), 1)


if __name__ == "__main__":
    unittest.main()
