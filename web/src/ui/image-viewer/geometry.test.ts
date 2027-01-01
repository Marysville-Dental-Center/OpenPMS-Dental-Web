// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import {
  fitScale,
  flippedOver,
  type Orientation,
  panned,
  placement,
  scaleOf,
  type Turn,
  toPicture,
  toView,
  turnedBy,
  WHOLE,
  zoomedAt,
} from "./geometry";

const image = { width: 300, height: 200 };
const view = { width: 1000, height: 800 };
const TURNS: Turn[] = [0, 90, 180, 270];
/** 100%: one pixel on one pixel. */
const actual = (turn: Turn) => ({ ...WHOLE, zoom: 1 / fitScale(view, image, turn) });

test("the whole picture fits, upright and on its side", () => {
  expect(fitScale(view, image, 0)).toBeCloseTo(1000 / 300);
  expect(fitScale(view, image, 90)).toBeCloseTo(800 / 300);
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
      const look = { zoom: 1 / fitScale(view, size, turn), panX: 0.3, panY: -7.7 };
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
    const after = placement(view, image, flippedOver({ turn, flipped: false }), actual(turn));
    const { x, y } = toView(before, { x: 30, y: 50 });
    expect(toView(after, { x: 30, y: 50 })).toEqual({ x: view.width - x, y });
  }
});

test("turning goes round", () => {
  expect(turnedBy({ turn: 270, flipped: true }, 90)).toEqual({ turn: 0, flipped: true });
  expect(turnedBy({ turn: 0, flipped: false }, -90)).toEqual({ turn: 270, flipped: false });
});

test("zooming keeps what is under the pointer", () => {
  const at = { x: 620, y: 310 };
  const orientation = { turn: 90, flipped: true } as const;
  const before = toPicture(placement(view, image, orientation, WHOLE), at);
  const look = zoomedAt(view, image, 90, WHOLE, 4, at);
  const after = toPicture(placement(view, image, orientation, look), at);
  expect(after.x).toBeCloseTo(before.x, 0);
  expect(after.y).toBeCloseTo(before.y, 0);
});

test("the zoom has ends, and 100% is always within them", () => {
  expect(zoomedAt(view, image, 0, WHOLE, 1000, { x: 0, y: 0 }).zoom).toBe(32);
  expect(zoomedAt(view, image, 0, WHOLE, 0.001, { x: 0, y: 0 }).zoom).toBe(0.25);
  const tiny = { width: 20, height: 20 };
  const look = zoomedAt(view, tiny, 0, WHOLE, 1 / fitScale(view, tiny, 0), { x: 500, y: 400 });
  expect(scaleOf(view, tiny, 0, look)).toBe(1);
});

test("the picture can't be lost from view", () => {
  const { panX, panY } = panned(view, image, 0, { zoom: 1, panX: 99999, panY: -99999 });
  expect(panX).toBeCloseTo(1000 - 48);
  expect(panY).toBeCloseTo(-((200 * 1000) / 300 + 800) / 2 + 48);
});
