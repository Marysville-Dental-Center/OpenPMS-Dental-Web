// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { enlarged, enlargedClip, nextMagnifier, spotRadius, stretch } from "./aids";
import { placement, toPicture, toView, WHOLE } from "./geometry";

const grays = (...values: number[]) => Uint8ClampedArray.from(values.flatMap((gray) => [gray, gray, gray, 255]));
const firstOf = (rgba: Uint8ClampedArray) => [...rgba].filter((_, at) => at % 4 === 0);

test("the grays of the spot are spread from black to white, and one that stands alone counts for nothing", () => {
  const spot = grays(...Array(150).fill(100), ...Array(149).fill(120), 110, 0);
  stretch(spot);
  const shown = firstOf(spot);
  expect([shown[0], shown[150], shown[299], shown[300]]).toEqual([0, 255, 128, 0]);
});

test("one gray alone stays, and so does what is no picture", () => {
  const even = grays(90, 90, 91);
  stretch(even);
  expect(firstOf(even)).toEqual([90, 90, 91]);
  const beside = Uint8ClampedArray.from([...grays(50, 100), 0, 0, 0, 0]);
  stretch(beside);
  expect(firstOf(beside)).toEqual([0, 255, 0]);
});

test("the magnifier keeps what is at the pointer there, and its size and that of the spot have their steps", () => {
  const view = { width: 400, height: 300 };
  const lie = { turn: 90, flipped: true };
  const matrix = placement(view, { width: 80, height: 60 }, lie, WHOLE);
  const box = { x: 110, y: 60, side: 180 };
  const large = enlarged(matrix, box, 4);
  const at = toView(large, toPicture(matrix, { x: 200, y: 150 }));
  expect(at.x).toBeCloseTo(200);
  expect(at.y).toBeCloseTo(150);
  expect(large.scale).toBe(4 * matrix.scale);
  expect(enlargedClip({ x: 190, y: 140, width: 20, height: 20 }, box, 2)).toEqual({
    ...{ x: 180, y: 130, width: 40, height: 40 },
  });
  expect([nextMagnifier(0), nextMagnifier(2), nextMagnifier(4)]).toEqual([2, 4, 0]);
  expect([spotRadius(80, true), spotRadius(300, true), spotRadius(35, false)]).toEqual([95, 300, 30]);
});
