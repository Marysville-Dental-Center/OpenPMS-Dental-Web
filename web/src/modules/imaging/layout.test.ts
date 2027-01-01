// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { type MountedDocument, wordsOf } from "./answers";
import { cropOf, fitScale, type Matrix, partsOf, placeBeyond, placeInSlot, type Size } from "./layout";
import { madeUpMount } from "./testing";

const slot = { width: 400, height: 300 };
const wide = { width: 800, height: 400 };
/** Where the corners of a picture land, to the pixel: top left, top right, bottom left. */
const corners = ([a, b, c, d, e, f]: Matrix, { width, height }: Size) =>
  [
    [0, 0],
    [width, 0],
    [0, height],
  ].map(([x = 0, y = 0]) => [Math.round(a * x + c * y + e), Math.round(b * x + d * y + f)]);

test("without a crop all of the picture fits, in the middle, whichever way it is turned", () => {
  expect(corners(placeInSlot(slot, wide, {}), wide)).toEqual([
    [0, 50],
    [400, 50],
    [0, 250],
  ]);
  // A quarter to the right: what was the left edge is on top.
  expect(corners(placeInSlot(slot, wide, { DegreesRotated: 90 }), wide)).toEqual([
    [275, 0],
    [275, 300],
    [125, 0],
  ]);
  expect(corners(placeInSlot(slot, wide, { DegreesRotated: 180 }), wide)).toEqual([
    [400, 250],
    [0, 250],
    [400, 50],
  ]);
  expect(placeInSlot(slot, wide, { DegreesRotated: -90 })).toEqual(placeInSlot(slot, wide, { DegreesRotated: 270 }));
});

test("it is flipped first and turned then", () => {
  // Flipped, the right edge is at the left; turned to the right, that edge is on top.
  expect(corners(placeInSlot(slot, wide, { IsFlipped: true, DegreesRotated: 90 }), wide)).toEqual([
    [275, 300],
    [275, 0],
    [125, 300],
  ]);
});

test("a slight turn makes the picture smaller, so that its corners stay in", () => {
  const points = corners(placeInSlot(slot, wide, { DegreesRotated: 10 }), wide).flat();
  expect(Math.min(...points)).toBeGreaterThanOrEqual(0);
  expect(fitScale(slot, wide, 10)).toBeLessThan(fitScale(slot, wide, 0));
});

test("sizes are rounded to whole pixels as in the Windows app, a half to the even one", () => {
  // 101 high in a slot of 3 to 2 is 151.5 wide, which counts as 152.
  expect(fitScale({ width: 300, height: 200 }, { width: 50, height: 101 }, 0)).toBe(300 / 152);
});

test("a crop: its center goes to the slot's center, its width fills the slot; up is positive", () => {
  const crop = { CropX: 100, CropY: 50, CropW: 200, CropH: 150 };
  const [a, b, c, d, e, f] = placeInSlot(slot, wide, crop);
  expect([a, b, c, d]).toEqual([2, 0, 0, 2]);
  const point = { x: wide.width / 2 + 100, y: wide.height / 2 - 50 };
  expect([a * point.x + e, d * point.y + f]).toEqual([200, 150]);
});

test("an old crop shows the same part as the new one it becomes", () => {
  // Of an 800 x 400 picture, the 200 x 100 around the point 500, 150: 100 to the right of its center and 50 above.
  const old: MountedDocument = { IsCropOld: true, CropX: 400, CropY: 100, CropW: 200, CropH: 100 };
  const across = { width: 200, height: 100 };
  const upright = { width: 100, height: 200 };
  const at = (DegreesRotated: number, IsFlipped = false) => cropOf({ ...old, DegreesRotated, IsFlipped }, wide);
  expect(at(0)).toEqual({ x: 100, y: 50, ...across });
  expect(at(90)).toEqual({ x: 50, y: -100, ...upright });
  expect(at(180)).toEqual({ x: -100, y: -50, ...across });
  expect(at(270)).toEqual({ x: -50, y: 100, ...upright });
  expect(at(0, true)).toEqual({ x: -100, y: 50, ...across });
  expect(at(90, true)).toEqual({ x: 50, y: 100, ...upright });
  expect(at(180, true)).toEqual({ x: 100, y: -50, ...across });
  expect(at(270, true)).toEqual({ x: -50, y: -100, ...upright });
  expect(at(12)).toEqual({ x: 400, y: 100, ...across });
  expect(cropOf({ ...old, CropH: 0 }, wide)).toBeNull();
  // The middle of what was cut out lands in the middle of the slot, whichever way it is turned.
  for (const turned of [0, 90, 180, 270]) {
    for (const IsFlipped of [false, true]) {
      const [a, b, c, d, e, f] = placeInSlot(slot, wide, { ...old, DegreesRotated: turned, IsFlipped });
      expect([a * 500 + c * 150 + e, b * 500 + d * 150 + f]).toEqual([200, 150]);
    }
  }
});

test("slots by their number, texts and images beside the mount apart", () => {
  const { places, texts, beside } = partsOf(madeUpMount);
  expect(places.map(({ slot, document, hidden }) => [slot.ItemOrder, document?.DocNum, hidden])).toEqual([
    [1, 61, 0],
    [2, 62, 0],
    [3, 63, 1],
    [4, undefined, 0],
  ]);
  expect(places[3]?.guide).toBe("Lower left");
  expect(texts.map((text) => text.TextShowing)).toEqual(["Right side"]);
  expect(beside.map(({ document }) => document?.DocNum)).toEqual([65]);
});

test("the slot above and below", () => {
  const { places } = partsOf(madeUpMount);
  const go = (from: number, direction: "up" | "down") => {
    const start = places[from - 1];
    return start && placeBeyond(places, start, direction)?.slot.ItemOrder;
  };
  expect([go(1, "down"), go(2, "down"), go(4, "up"), go(1, "up"), go(3, "down")]).toEqual([
    3,
    4,
    2,
    undefined,
    undefined,
  ]);
});

test("a text in a mount shows as the API has filled it in, and as it is stored where it hasn't", () => {
  const stored = { ItemOrder: 0, TextShowing: "[name]" };
  const texts = [stored, { ...stored, TextFilled: "Ines" }, { ...stored, TextFilled: "" }];
  expect(texts.map(wordsOf)).toEqual(["[name]", "Ines", ""]);
});
