// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { periodName, periods, rangeIn, step } from "./period";

const today = "2027-01-12"; // a Tuesday
const of = (name: string, day = today) => periods.find((one) => one.name === name)?.range(day);

test("the periods on a day, over the turn of a year", () => {
  expect(periods.map(({ name, range }) => [name, range(today).from, range(today).to])).toEqual([
    ["Today", "2027-01-12", "2027-01-12"],
    ["Yesterday", "2027-01-11", "2027-01-11"],
    ["This week", "2027-01-10", "2027-01-16"],
    ["Last week", "2027-01-03", "2027-01-09"],
    ["This month", "2027-01-01", "2027-01-31"],
    ["Last month", "2026-12-01", "2026-12-31"],
    ["This quarter", "2027-01-01", "2027-03-31"],
    ["Last quarter", "2026-10-01", "2026-12-31"],
    ["This year", "2027-01-01", "2027-12-31"],
    ["Last year", "2026-01-01", "2026-12-31"],
  ]);
  expect(of("This month", "2028-02-29")).toEqual({ from: "2028-02-01", to: "2028-02-29" });
  expect(of("This quarter", "2026-08-31")).toEqual({ from: "2026-07-01", to: "2026-09-30" });
  expect(of("This week", "2027-01-10")?.from).toBe("2027-01-10");
});

test("a range is called what it is, whoever typed it", () => {
  for (const { name, range } of periods) expect(periodName(range(today), today)).toBe(name);
  expect(periodName({ from: "2027-01-02", to: "2027-01-12" }, today)).toBe("Custom");
});

test("a step is as long as the range itself", () => {
  const go = (from: string, to: string, direction: 1 | -1) => {
    const next = step({ from, to }, direction);
    return [next.from, next.to];
  };
  expect(go("2027-01-12", "2027-01-12", -1)).toEqual(["2027-01-11", "2027-01-11"]);
  expect(go("2027-01-01", "2027-01-31", 1)).toEqual(["2027-02-01", "2027-02-28"]);
  expect(go("2027-02-01", "2027-02-28", 1)).toEqual(["2027-03-01", "2027-03-31"]);
  expect(go("2026-10-01", "2026-12-31", -1)).toEqual(["2026-07-01", "2026-09-30"]);
  expect(go("2026-01-01", "2026-12-31", -1)).toEqual(["2025-01-01", "2025-12-31"]);
  expect(go("2027-01-10", "2027-01-16", 1)).toEqual(["2027-01-17", "2027-01-23"]);
  expect(go("2027-01-05", "2027-01-14", -1)).toEqual(["2026-12-26", "2027-01-04"]);
  // Over the change of the clock in March
  expect(go("2027-03-10", "2027-03-16", 1)).toEqual(["2027-03-17", "2027-03-23"]);
  expect(go("2027-01-12", "2027-01-01", 1)).toEqual(["2027-01-12", "2027-01-01"]);
});

test("an address that makes no sense names no range", () => {
  expect(rangeIn({ from: "2027-01-01", to: "2027-01-31" })).toEqual({ from: "2027-01-01", to: "2027-01-31" });
  for (const [from, to] of [
    [undefined, undefined],
    ["2027-01-01", undefined],
    ["2027-01-31", "2027-01-01"],
    ["2027-13-01", "2027-14-01"],
    ["today", "today"],
  ])
    expect(rangeIn({ from, to })).toBeUndefined();
});
