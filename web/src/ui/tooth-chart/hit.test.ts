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

/** Tells what is hit at a place in mm from the middle of the mouth. */
function hitsOf(content: ChartContent) {
  const input = { content, teeth: arrangeTeeth(content), view, selected: new Set<never>(), focused: null };
  const scene = buildScene(input, testModels, null);
  return (x: number, y: number) =>
    hitAt(scene, testModels, { x: view.width / 2 + x * view.scale, y: view.height / 2 - y * view.scale });
}

const hitIn = (content: ChartContent, x: number, y: number) => hitsOf(content)(x, y);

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

test("from the tongue a click on the outer row finds L, and mesial where it was", () => {
  const input = { content: {}, teeth: arrangeTeeth({}), view, selected: new Set<never>(), focused: null };
  const scene = buildScene({ ...input, angle: { tilt: 0, turn: 0, isFromTongue: true } }, testModels, null);
  const at = (x: number, y: number) =>
    hitAt(scene, testModels, { x: view.width / 2 + x * view.scale, y: view.height / 2 - y * view.scale });
  expect(at(xOf("9"), 25)).toEqual({ tooth: "9", surface: "L" });
  expect(at(xOf("8") + 3.7, 24)?.surface).toBe("M");
  expect(at(xOf("3"), 13)?.surface).toBe("O");
});

/**
 * Places on the right half of the chart, in mm, that lay well inside a surface (0.9 mm from every border) when the teeth still had the
 * models as the Windows program has them. Refining may move a border a little, but never a surface.
 */
const places = {
  permanent: {
    B: "-51,25 -33,25 -26,25 -47,-25 -36,-25 -27,-25 -20,-25",
    F: "-19,25 -18,25 -12,25 -11,25 -5,25 -4,25 -19,23 -18,23 -5,23 -4,23 -3,23 -14,-23 -13,-23 -14,-25 -13,-25",
    L: "-19,13 -18,13 -12,13 -11,13 -5,13 -4,13 -51,11 -47,-11 -36,-11 -14,-13 -13,-13",
    M: "-1,25",
    O: "-59,15 -53,15 -52,15 -51,15 -50,15 -43,15 -42,15 -40,15 -34,15 -32,15 -58,-15 -57,-15 -48,-15 -47,-15 -46,-15 -37,-15 -36,-15 -21,-15 -58,-17 -57,-17 -48,-17 -47,-17 -37,-17 -36,-17 -35,-17",
    V: "-8,-29 -7,-29 -3,-29 -2,-29",
  },
  primary: {
    B: "-52,25 -60,-25 -38,-25 -27,-37 -20,-37",
    I: "-19,15 -18,15",
    L: "-52,11 -60,-11 -39,-11",
    M: "-1,37",
    O: "-60,15 -54,15 -44,15 -41,15 -33,15 -61,-15 -60,-15 -59,-15 -50,-15 -49,-15 -39,-15 -38,-15 -29,-15 -28,-15 -60,-17 -50,-17 -49,-17 -39,-17 -38,-17",
    V: "-8,-41 -7,-41 -3,-41 -2,-41",
  },
} as const;

test("every surface is clicked where it always was", () => {
  const primaries = (["4", "5", "6", "7", "8", "25", "26", "27", "28", "29"] as const).map(
    (tooth) => ({ kind: "primary", tooth }) as const,
  );
  for (const [teeth, surfaces] of [
    [[], places.permanent],
    [primaries, places.primary],
  ] as const) {
    const hit = hitsOf({ teeth });
    for (const [surface, all] of Object.entries(surfaces)) {
      for (const place of all.split(" ")) {
        const [x = 0, y = 0] = place.split(",").map(Number);
        expect(hit(x, y)?.surface, `${surface} at ${place}`).toBe(surface);
      }
    }
  }
});
