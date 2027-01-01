// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { type Block, noBlock } from "./blocks";
import { firstLook, linesOf, placeIn } from "./graph";
import type { Names } from "./people";

// SAMP stands before EXAM in the practice's order.
const names = {
  place: (ProvNum: number | null, EmployeeNum: number | null) => (ProvNum ? 10 - ProvNum : EmployeeNum),
} as Names;
const hours = (whose: Partial<Block>, start: number, stop: number): Block => ({
  ...noBlock,
  ...whose,
  times: { start: start * 60, stop: stop * 60 },
});
const exam = { SchedType: "Provider", ProvNum: 1 } as const;
const samp = { SchedType: "Provider", ProvNum: 2 } as const;
const fran = { SchedType: "Employee", EmployeeNum: 1 } as const;
const blocks = [
  ["a", hours(fran, 7, 12)],
  ["b", hours(exam, 13, 15)],
  ["c", hours(exam, 8, 12)],
  ["d", hours(samp, 9, 16)],
  ["e", { ...noBlock, Note: "Staff meeting" }],
  ["f", { ...noBlock, Note: "Example Day", isHoliday: true }],
] as const;
const keys = (look: Partial<typeof firstLook>) =>
  linesOf(blocks, { ...firstLook, ...look }, names).map(({ key }) => key);

test("notes first, by their words; then the providers, then the employees, a line for each", () => {
  // By the stop it is the last block of each that counts.
  expect(keys({})).toEqual(["f", "e", "p1", "p2", "e1"]);
  expect(keys({ sort: "start" })).toEqual(["f", "e", "p1", "p2", "e1"]);
  expect(keys({ sort: "name" })).toEqual(["f", "e", "p2", "p1", "e1"]);
  expect(linesOf(blocks, firstLook, names)[2]?.blocks.map((one) => one.times?.start)).toEqual([480, 780]);
});

test("what isn't ticked isn't drawn", () => {
  expect(keys({ notes: false })).toEqual(["p1", "p2", "e1"]);
  expect(keys({ providers: false, notes: false })).toEqual(["e1"]);
  expect(keys({ employees: false, notes: false })).toEqual(["p1", "p2"]);
});

test("a bar lies between the two hours, and is cut off at them", () => {
  const look = { from: 8, to: 18 };
  expect(placeIn(look, 9 * 60, 13 * 60)).toEqual({ left: 10, width: 40 });
  expect(placeIn(look, 6 * 60, 9 * 60)).toEqual({ left: 0, width: 10 });
  expect(placeIn(look, 17 * 60, 20 * 60)).toEqual({ left: 90, width: 10 });
  expect(placeIn(look, 5 * 60, 8 * 60)).toBeNull();
});
