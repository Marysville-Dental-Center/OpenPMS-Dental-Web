// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import {
  clipOf,
  fitScale,
  fromCenter,
  lieWords,
  type Orientation,
  onShown,
  panned,
  placement,
  scaleOf,
  type Turn,
  toPicture,
  toView,
  WHOLE,
  zoomedAt,
} from "./geometry";

const image = { width: 300, height: 200 };
const view = { width: 1000, height: 800 };
const TURNS: Turn[] = [0, 90, 180, 270];
const upright = { turn: 0, flipped: false };
const onItsSide = { turn: 90, flipped: false };
/** 100%: one pixel on one pixel. */
const actual = (turn: Turn) => ({ ...WHOLE, zoom: 1 / fitScale(view, image, { turn, flipped: false }) });

test("the whole picture fits, upright and on its side", () => {
  expect(fitScale(view, image, upright)).toBeCloseTo(1000 / 300);
  expect(fitScale(view, image, onItsSide)).toBeCloseTo(800 / 300);
});

test("where the corner of the first pixel goes", () => {
  const corner = (orientation: Orientation) =>
    toView(placement(view, image, orientation, actual(orientation.turn)), { x: 0, y: 0 });
  // The picture lies from 350, 300 to 650, 500; on its side from 400, 250 to 600, 550.
  expect(corner({ turn: 0, flipped: false })).toEqual({ x: 350, y: 300 });
  expect(corner({ turn: 90, flipped: false })).toEqual({ x: 600, y: 250 });
  expect(corner({ turn: 180, flipped: false })).toEqual({ x: 650, y: 500 });
  expect(corner({ turn: 270, flipped: false })).toEqual({ x: 400, y: 550 });
  // Flipped first, then turned.
  expect(corner({ turn: 0, flipped: true })).toEqual({ x: 650, y: 300 });
  expect(corner({ turn: 90, flipped: true })).toEqual({ x: 600, y: 550 });
});

test("at 100% every pixel lies on exactly one pixel of the screen, also when the sizes are odd", () => {
  for (const turn of TURNS) {
    for (const size of [
      { width: 301, height: 200 },
      { width: 301, height: 201 },
    ]) {
      const look = { zoom: 1 / fitScale(view, size, { turn, flipped: true }), panX: 0.3, panY: -7.7 };
      const matrix = placement(view, size, { turn, flipped: true }, look);
      expect(matrix.scale).toBe(1);
      const { x, y } = toView(matrix, { x: 0, y: 0 });
      expect([x % 1, y % 1]).toEqual([0, 0]);
    }
  }
});

test("back from the view to the picture", () => {
  for (const turn of TURNS) {
    for (const flipped of [false, true]) {
      const matrix = placement(view, image, { turn, flipped }, { zoom: 3.3, panX: 40, panY: -25 });
      const back = toPicture(matrix, toView(matrix, { x: 12.5, y: 190 }));
      expect(back.x).toBeCloseTo(12.5);
      expect(back.y).toBeCloseTo(190);
    }
  }
});

test("flipping changes left and right on the screen, however the picture is turned", () => {
  for (const turn of TURNS) {
    const before = placement(view, image, { turn, flipped: false }, actual(turn));
    // As the Windows app stores it: a picture on its side is turned the other way around.
    const after = placement(view, image, { turn: (360 - turn) % 360, flipped: true }, actual(turn));
    const { x, y } = toView(before, { x: 30, y: 50 });
    expect(toView(after, { x: 30, y: 50 })).toEqual({ x: view.width - x, y });
  }
});

test("zooming keeps what is under the pointer", () => {
  const at = { x: 620, y: 310 };
  const orientation = { turn: 90, flipped: true } as const;
  const before = toPicture(placement(view, image, orientation, WHOLE), at);
  const look = zoomedAt(view, image, orientation, WHOLE, 4, at);
  const after = toPicture(placement(view, image, orientation, look), at);
  expect(after.x).toBeCloseTo(before.x, 0);
  expect(after.y).toBeCloseTo(before.y, 0);
});

test("the zoom has ends, and 100% is always within them", () => {
  expect(zoomedAt(view, image, upright, WHOLE, 1000, { x: 0, y: 0 }).zoom).toBe(32);
  expect(zoomedAt(view, image, upright, WHOLE, 0.001, { x: 0, y: 0 }).zoom).toBe(0.25);
  const tiny = { width: 20, height: 20 };
  const look = zoomedAt(view, tiny, upright, WHOLE, 1 / fitScale(view, tiny, upright), { x: 500, y: 400 });
  expect(scaleOf(view, tiny, upright, look)).toBe(1);
});

test("the picture can't be lost from view", () => {
  const { panX, panY } = panned(view, image, upright, { zoom: 1, panX: 99999, panY: -99999 });
  expect(panX).toBeCloseTo(1000 - 48);
  expect(panY).toBeCloseTo(-((200 * 1000) / 300 + 800) / 2 + 48);
});

test("a crop fits into the view by itself, with its center in the middle, and the rest is cut off", () => {
  // The right upper quarter of the picture on its side: 200 wide and 300 high.
  const lie = { ...onItsSide, crop: { x: 50, y: 75, width: 100, height: 150 } };
  expect(fitScale(view, image, lie)).toBeCloseTo(800 / 150);
  const actualSize = { ...WHOLE, zoom: 150 / 800 };
  const matrix = placement(view, image, lie, actualSize);
  expect(matrix.scale).toBe(1);
  expect(clipOf(matrix, image, lie)).toEqual({ x: 450, y: 325, width: 100, height: 150 });
  // Clockwise on its side: what was left above is right above.
  expect(toView(matrix, { x: 0, y: 0 })).toEqual({ x: 550, y: 325 });
  expect(toView(matrix, { x: 150, y: 100 })).toEqual({ x: 450, y: 475 });
  expect(clipOf(placement(view, image, onItsSide, WHOLE), image, onItsSide)).toBeNull();
});

test("turned by any angle all of it fits, about its center", () => {
  const lie = { turn: 30, flipped: false };
  const matrix = placement(view, image, lie, WHOLE);
  const corners = [
    { x: 0, y: 0 },
    { x: 300, y: 0 },
    { x: 300, y: 200 },
    { x: 0, y: 200 },
  ].map((corner) => toView(matrix, corner));
  const reach = (values: number[]) => [Math.min(...values), Math.max(...values)];
  const [left = 0, right = 0] = reach(corners.map(({ x }) => x));
  const [top = 0, bottom = 0] = reach(corners.map(({ y }) => y));
  expect(bottom - top).toBeCloseTo(800);
  expect(left + right).toBeCloseTo(1000, -0.5);
  expect(top).toBeCloseTo(0, 0);
});

test("a point as a crop measures it, and back", () => {
  expect(fromCenter(image, onItsSide, { x: 0, y: 0 })).toEqual({ x: 100, y: -150 });
  expect(fromCenter(image, { turn: 90, flipped: true }, { x: 0, y: 0 })).toEqual({ x: 100, y: 150 });
  for (const turn of [0, 30, 90, 180, 270, -12.5]) {
    for (const flipped of [false, true]) {
      const back = onShown(image, { turn, flipped }, { x: 20, y: 130 });
      expect(back.x).toBeCloseTo(20);
      expect(back.y).toBeCloseTo(130);
    }
  }
});

test("the corner of a crop stays on what shows", () => {
  expect(onShown(image, upright, { x: -40, y: 900 })).toEqual({ x: 0, y: 200 });
  const lie = { turn: 0, flipped: true, crop: { x: 50, y: 0, width: 100, height: 100 } };
  // Flipped, the crop at the right shows what was taken at the left.
  expect(onShown(image, lie, { x: 300, y: 0 })).toEqual({ x: 150, y: 50 });
  expect(onShown(image, lie, { x: 0, y: 0 })).toEqual({ x: 50, y: 50 });
});

test("how it lies, in words", () => {
  expect(lieWords({ turn: 360, flipped: false, crop: null })).toEqual([]);
  expect(lieWords({ turn: -12.5, flipped: true, crop: { x: 1, y: 1, width: 30, height: 20 } })).toEqual([
    "turned 347.5° clockwise",
    "flipped",
    "cropped to 30 × 20",
  ]);
});
