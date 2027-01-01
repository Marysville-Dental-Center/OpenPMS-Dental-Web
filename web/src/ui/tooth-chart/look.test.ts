// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { dragged, isChanged, lookWords, movedBy, normalLook, rested, showing, withAngles, zoomedAt } from "./look";
import { viewOf } from "./view";

test("the jaw under the hand follows it, the other one does the same, and nothing goes past its end", () => {
  const upper = { x: 0.5, y: 0.3 };
  const lower = { x: 0.5, y: 0.7 };
  expect(dragged(normalLook, upper, { x: 0.5, y: 0.05 }).tilt).toBeCloseTo(30);
  expect(dragged(normalLook, lower, { x: 0.5, y: 0.95 }).tilt).toBeCloseTo(30);
  expect(dragged(normalLook, upper, { x: 0.75, y: 0.3 }).turn).toBeCloseTo(40);
  expect(withAngles(normalLook, 200, -200)).toMatchObject({ tilt: 75, turn: -70 });
  expect(withAngles(normalLook, -200, 200)).toMatchObject({ tilt: -20, turn: 70 });
  // In a larger chart of which the upper half is seen, the lower part of the picture is still the upper jaw.
  const larger = zoomedAt(normalLook, { x: 0, y: 0 }, 4);
  expect(dragged(larger, lower, { x: 0.5, y: 0.45 }).tilt).toBeCloseTo(30);
});

test("an unsteady hand turns nothing, each direction by itself", () => {
  expect(rested(withAngles(normalLook, 30, 3))).toMatchObject({ tilt: 30, turn: 0 });
  expect(isChanged(rested(withAngles(normalLook, 3, -3)))).toBe(false);
});

test("what is under the pointer stays there when the chart gets larger, up to four times", () => {
  const at = { x: 0.8, y: 0.25 };
  const larger = zoomedAt(normalLook, at, 2);
  expect(larger.part.x + at.x / 2).toBeCloseTo(at.x);
  expect(larger.part.y + at.y / 2).toBeCloseTo(at.y);
  expect(zoomedAt(larger, at, 10).zoom).toBe(4);
  expect(zoomedAt(larger, at, 0.51)).toEqual(normalLook);
  // It goes with the hand as far as its edge.
  expect(movedBy(larger, { x: 5, y: -5 }).part).toEqual({ x: 0, y: 0.5 });
  const shown = showing(larger, { x: 0.1, y: 0.25 });
  expect(shown.part.x).toBeLessThan(0.1);
  expect(showing(shown, { x: 0.1, y: 0.25 })).toEqual(shown);
});

test("a line says from where it is seen", () => {
  expect(lookWords(normalLook, true)).toBe("");
  expect(lookWords(zoomedAt(normalLook, { x: 0, y: 0 }, 2), true)).toBe("Zoomed in");
  expect(lookWords(withAngles(normalLook, 30, 0), false)).toBe("Seen from another angle");
  expect(lookWords({ ...normalLook, isFromTongue: true }, true)).toBe(
    "Seen from the tongue side. Drawings and text are hidden",
  );
});

test("a part of a larger chart measures as the whole one", () => {
  const whole = viewOf(800, 500);
  const part = viewOf(800, 500, 1, { zoom: 2, part: { x: 0.25, y: 0.5 } });
  expect(part.scale).toBe(2 * whole.scale);
  expect(part.whole).toEqual({ x: -400, y: -500, width: 1600, height: 1000 });
  expect([part.left, part.top]).toEqual([2 * whole.left - 400, -500]);
});
