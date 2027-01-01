// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { type Visit, visitsOf } from "./visits";

const visit = (
  AptNum: number,
  AptStatus: Visit["AptStatus"],
  day: string | null,
  more: Partial<Visit> = {},
): Visit => ({
  AptNum,
  ETag: "",
  AptStatus,
  UnschedStatus: null,
  AptDateTime: day && `${day}T09:00:00-08:00`,
  Pattern: "XXXX",
  ProvNum: 1,
  ProvHyg: null,
  IsHygiene: false,
  ClinicNum: null,
  Op: null,
  NextAptNum: null,
  ItemOrderPlanned: 0,
  ProcDescript: "",
  Note: "",
  ...more,
});

test("the words, the colors and the planned ones behind the others", () => {
  const all = [
    visit(1, "Planned", null, { ItemOrderPlanned: 2 }),
    visit(2, "Planned", null, { ItemOrderPlanned: 1 }),
    visit(3, "Planned", null, { ItemOrderPlanned: 3 }),
    visit(4, "Complete", "2027-01-04", { NextAptNum: 2 }),
    visit(5, "Scheduled", "2027-01-12"),
    visit(6, "Scheduled", "2027-02-01", { NextAptNum: 3 }),
    visit(7, "UnschedList", "2026-12-01"),
    visit(8, "Broken", "2026-12-02"),
    visit(9, "PtNote", "2026-12-03"),
  ];
  const lines = visitsOf(all, "2027-01-12").map(({ one, status, ink, hasDay }) => [one.AptNum, status, ink, hasDay]);
  expect(lines).toEqual([
    [4, "Complete", 10, true],
    [5, "Today", 8, true],
    [6, "Scheduled", 12, true],
    [7, "Unscheduled", 14, false],
    [8, "Broken", 14, true],
    [9, "Patient note", 18, false],
    // The one that is done is left out, and the others are counted without it.
    [1, "Planned #1", 16, false],
    [3, "Planned #2 (Scheduled)", 16, false],
  ]);
});
