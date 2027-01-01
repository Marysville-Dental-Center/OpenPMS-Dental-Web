// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { lengthBetween, lengthText, spacingOfScale } from "./measure";

const from = { x: 10, y: 10 };
const to = { x: 40, y: 50 };

test("the scale as the Windows app stores it", () => {
  expect(spacingOfScale("20 1 mm")).toEqual({ x: 0.05, y: 0.05, unit: "mm", decimals: 1 });
  expect(spacingOfScale("20 2")).toEqual({ x: 0.05, y: 0.05, unit: "", decimals: 2 });
  for (const none of ["", "0 1 mm", "x 1 mm", "-3 1 mm"]) expect(spacingOfScale(none)).toBeNull();
});

test("a length in units, and plainly in pixels when the scale isn't known", () => {
  expect(lengthText(from, to, { x: 0.05, y: 0.05, unit: "mm", decimals: 1 })).toBe("2.5 mm");
  expect(lengthText(from, to, { x: 0.05, y: 0.05, unit: "", decimals: 2 })).toBe("2.50");
  expect(lengthText(from, to)).toBe("50 pixels");
});

test("pixels that aren't square", () => {
  expect(lengthBetween(from, to, { x: 0.1, y: 0.1, unit: "mm", decimals: 1 })).toBeCloseTo(5);
  expect(lengthBetween(from, to, { x: 0.2, y: 0.2 * 0.75, unit: "mm", decimals: 1 })).toBeCloseTo(Math.hypot(6, 6));
});
