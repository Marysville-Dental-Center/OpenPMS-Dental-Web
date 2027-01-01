// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { startsIn } from "./clinicHere";

const anywhere = { ClinicNums: [], DefaultClinicNum: 5 };
const limited = { IsRestricted: true, ClinicNums: [3, 4], DefaultClinicNum: 4 };
const all = [3, 4, 5, 7];
const theirs = [3, 4];

// 9 is a hidden clinic.
test.each([
  ["noted", 7, 7],
  ["the headquarters noted", 0, 0],
  ["nothing noted: one's own", undefined, 5],
  ["a hidden one noted", 9, 0],
])("by the person, kept to none: %s", (_, clinic, here) => {
  expect(startsIn(anywhere, all, { of: "User", clinic })).toBe(here);
});

test.each([
  ["noted", 3, 3],
  ["another's noted", 7, 4],
  ["the headquarters noted", 0, 4],
  ["nothing noted", undefined, 4],
])("by the person, kept to some: %s", (_, clinic, here) => {
  expect(startsIn(limited, theirs, { of: "User", clinic })).toBe(here);
});

test.each([
  ["a clinic", 7, 7, 4],
  ["one of theirs", 3, 3, 3],
  ["no clinic", 0, 0, 4],
  ["nobody knows where it stands", null, 5, 4],
])("by the computer, %s: kept to none, and kept to some", (_, clinic, free, kept) => {
  expect(startsIn(anywhere, all, { of: "Workstation", clinic })).toBe(free);
  expect(startsIn(limited, theirs, { of: "Workstation", clinic })).toBe(kept);
});

test("else in one's own clinic, in the first of one's own, and at the headquarters only who may", () => {
  const none = { of: "None" } as const;
  expect(startsIn(anywhere, all, none)).toBe(5);
  expect(startsIn({ ClinicNums: [] }, all, none)).toBe(0);
  expect(startsIn({ ...anywhere, DefaultClinicNum: 9 }, all, none)).toBe(0);
  expect(startsIn(limited, theirs, none)).toBe(4);
  expect(startsIn({ ...limited, DefaultClinicNum: null }, theirs, none)).toBe(3);
  // All of theirs are hidden.
  expect(startsIn({ ...limited, ClinicNums: [8, 9], DefaultClinicNum: 9 }, [], none)).toBe(9);
  expect(startsIn({ IsRestricted: true, ClinicNums: [] }, [], none)).toBe(0);
});
