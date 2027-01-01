// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { arrangeTeeth } from "./arrange";
import type { ChartContent } from "./content";
import { hitAt } from "./hit";
import { buildScene } from "./scene";
import { type ToothId, xOf } from "./teeth";
import { testModels } from "./testModels";
import { viewOf } from "./view";

const view = viewOf(1300, 973);

/** What is hit at a place in mm from the middle of the mouth. */
function hitIn(content: ChartContent, x: number, y: number) {
  const input = { content, teeth: arrangeTeeth(content), view, selected: new Set<never>(), focused: null };
  const scene = buildScene(input, testModels, null);
  return hitAt(scene, testModels, { x: view.width / 2 + x * view.scale, y: view.height / 2 - y * view.scale });
}

test("each part of a tooth is found by where it is drawn", () => {
  // The chewing side of tooth 3 stands at 13, its crown seen from the cheek below 29, its roots above it.
  expect(hitIn({}, xOf("3"), 13)).toMatchObject({ tooth: "3", surface: "O" });
  expect(hitIn({}, xOf("3"), 40)).toEqual({ tooth: "3", surface: null });
  expect(hitIn({}, xOf("3"), 25)?.tooth).toBe("3");
  expect(hitIn({}, xOf("9"), 27)).toEqual({ tooth: "9", surface: "F" });
});

test("mesial is toward the middle on both sides", () => {
  const surfaces = (tooth: ToothId) => [-4, 4].map((aside) => hitIn({}, xOf(tooth) + aside, 15)?.surface);
  expect(surfaces("3")).toEqual(["D", "M"]);
  expect(surfaces("14")).toEqual(["M", "D"]);
});

test("where nothing is drawn nothing is hit", () => {
  expect(hitIn({}, 0, 0)).toBeNull();
  expect(hitIn({ teeth: [{ kind: "missing", tooth: "3" }] }, xOf("3"), 13)).toBeNull();
});

test("a pale tooth is hit only where no other lies over it", () => {
  const teeth = [{ kind: "primary", tooth: "4" }] as const;
  expect(hitIn({ teeth }, xOf("4"), 13)?.tooth).toBe("A");
  expect(hitIn({ teeth }, xOf("4"), 45)?.tooth).toBe("4");
});

test("a shifted tooth is found at its new place", () => {
  const teeth = [{ kind: "moved", tooth: "30", shiftM: 5 }] as const;
  expect(hitIn({ teeth }, xOf("30") + 8, -13)?.tooth).toBe("30");
});
