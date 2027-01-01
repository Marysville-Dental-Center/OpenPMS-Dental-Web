// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { arrangeTeeth } from "./arrange";
import type { ToothState } from "./content";
import { isSameSelection, movePress, neighborOf, numberRows, press, teethPassed, toothAt } from "./selecting";
import { xOf } from "./teeth";

const plain = arrangeTeeth({});

function withStates(...teeth: ToothState[]) {
  return arrangeTeeth({ teeth });
}

test("the nearest column counts, wherever in it one clicks", () => {
  expect(toothAt(plain, { x: -42, y: 40 })).toBe("3");
  expect(toothAt(plain, { x: -42, y: 1 })).toBe("3");
  expect(toothAt(plain, { x: -38, y: -1 })).toBe("30");
  expect(toothAt(plain, { x: 500, y: -1 })).toBe("17");
  expect(toothAt(withStates({ kind: "missing", tooth: "3" }), { x: -42, y: 20 })).toBe("3");
});

test("a hidden tooth can't be selected, its neighbor is", () => {
  expect(toothAt(withStates({ kind: "hidden", tooth: "3" }), { x: -42, y: 20 })).toBe("2");
});

test("the primary tooth is meant, except near the middle line where the permanent number stands", () => {
  const teeth = withStates({ kind: "primary", tooth: "4" }, { kind: "primary", tooth: "20" });
  const upper = xOf("4");
  const lower = xOf("20");
  expect([30, 5.2, 5, 0.5].map((y) => toothAt(teeth, { x: upper, y }))).toEqual(["A", "A", "4", "4"]);
  expect([-0.5, -4.3, -4.5, -30].map((y) => toothAt(teeth, { x: lower, y }))).toEqual(["20", "20", "K", "K"]);
  const hidden = withStates({ kind: "primary", tooth: "4" }, { kind: "hidden", tooth: "4" });
  expect(toothAt(hidden, { x: upper, y: 1 })).toBe("A");
});

test("of a shift only whole millimeters count", () => {
  const between = (xOf("2") + xOf("3")) / 2;
  const shifted = (shiftM: number) =>
    toothAt(withStates({ kind: "moved", tooth: "3", shiftM }), { x: between + 0.3, y: 9 });
  expect([shifted(0), shifted(0.9), shifted(1)]).toEqual(["3", "3", "2"]);
});

test("a quick movement takes the teeth between, but not into the other jaw", () => {
  expect(teethPassed(plain, "3", "7", 20)).toEqual(["7", "4", "5", "6"]);
  expect(teethPassed(plain, "7", "3", 20)).toEqual(["3", "4", "5", "6"]);
  expect(teethPassed(plain, "3", "30", -20)).toEqual(["30"]);
});

test("pressing turns a tooth on or off, and so does moving over others", () => {
  const first = press(plain, ["5"], { x: xOf("3"), y: 20 });
  expect(first).toEqual({ tooth: "3", selected: ["5", "3"], hasMoved: false });
  expect(movePress(plain, first, { x: xOf("3") + 1, y: 20 })).toBe(first);
  const moved = movePress(plain, first, { x: xOf("6"), y: 20 });
  expect(moved.hasMoved).toBe(true);
  expect(isSameSelection(moved.selected, ["3", "4", "6"])).toBe(true);
});

test("arrow keys go as the chart looks", () => {
  expect([neighborOf(plain, "8", "right"), neighborOf(plain, "8", "left")]).toEqual(["9", "7"]);
  expect([neighborOf(plain, "16", "right"), neighborOf(plain, "1", "left")]).toEqual(["16", "1"]);
  expect([neighborOf(plain, "3", "down"), neighborOf(plain, "30", "up"), neighborOf(plain, "3", "up")]).toEqual([
    "30",
    "4",
    "3",
  ]);
  const mixed = withStates({ kind: "primary", tooth: "4" });
  expect(numberRows(mixed)[0]).toEqual(["A"]);
  expect([neighborOf(mixed, "4", "up"), neighborOf(mixed, "A", "down")]).toEqual(["A", "4"]);
});
