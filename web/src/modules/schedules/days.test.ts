// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { monthsFrom, targetsOf, weekAt, weeksOf } from "./days";

test("a month is whole weeks of the view, with the days of its neighbors", () => {
  const { from, to } = monthsFrom("2027-01-12", 1);
  expect([from, to]).toEqual(["2027-01-01", "2027-01-31"]);
  const weeks = weeksOf(from, to, "WorkWeek");
  // January 1 is a Friday: its week is there. January 31 is a Sunday, and the week after has no work day in January.
  expect(weeks.map(([first]) => first)).toEqual(["2026-12-28", "2027-01-04", "2027-01-11", "2027-01-18", "2027-01-25"]);
  expect(weeksOf(from, to, "FullWeek")).toHaveLength(6);
  expect(weeksOf(from, to, "Weekend")[0]).toEqual(["2026-12-27", "2027-01-02"]);
  expect(monthsFrom("2027-01-12", 12).to).toBe("2027-12-31");
});

test("a week as the server takes it", () => {
  expect(weekAt("2027-01-13", "WorkWeek")).toEqual({ from: "2027-01-11", to: "2027-01-15" });
  expect(weekAt("2027-01-13", "FullWeek")).toEqual({ from: "2027-01-10", to: "2027-01-16" });
});

test("a day repeated passes over the days that aren't worked, a week goes day by day", () => {
  const days = targetsOf("day", "2027-01-04", "2027-01-07", 4, "WorkWeek").map(({ to }) => to);
  expect(days).toEqual(["2027-01-07", "2027-01-08", "2027-01-11", "2027-01-12"]);
  expect(targetsOf("day", "2027-01-04", "2027-01-09", 3, "Weekend").map(({ to }) => to)).toEqual([
    "2027-01-09",
    "2027-01-10",
    "2027-01-16",
  ]);
  const weeks = targetsOf("week", "2027-01-06", "2027-02-03", 2, "WorkWeek");
  expect(weeks).toHaveLength(10);
  expect(weeks[0]).toEqual({ from: "2027-01-04", to: "2027-02-01" });
  expect(weeks.at(-1)).toEqual({ from: "2027-01-08", to: "2027-02-12" });
});
