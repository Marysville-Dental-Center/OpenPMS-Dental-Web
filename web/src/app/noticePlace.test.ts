// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { placeFor } from "./noticePlace";

const screen = { width: 1280, height: 800 };
const own = { width: 400, height: 50 };
const foot = (left: number, right: number, top: number, bottom = 800) => ({ left, right, top, bottom });

test("with nothing at the foot it stands in the middle", () => {
  expect(placeFor(screen, own, null, [])).toEqual({ middle: 640, most: 576, bottom: 24 });
});

test("beside an open panel it stands over the page, and the panel's foot is free", () => {
  const panel = { left: 820, right: 1280, top: 190, bottom: 800 };
  const { middle, most, bottom } = placeFor(screen, own, panel, [foot(820, 1280, 736)]);
  expect(middle + most / 2).toBeLessThan(820);
  expect(bottom).toBe(24);
});

test("where a panel leaves no room beside it, and over a page's own bars, it stands above them", () => {
  const panel = { left: 120, right: 1280, top: 190, bottom: 800 };
  expect(placeFor(screen, own, panel, [foot(120, 1280, 736)]).bottom).toBe(72);
  // The ways at the foot of a tablet, and a bar above them.
  const tablet = { width: 820, height: 1180 };
  expect(placeFor(tablet, own, null, [foot(0, 820, 1060, 1116), foot(0, 820, 1120, 1180)]).bottom).toBe(128);
});

test("a bar elsewhere doesn't lift it, and one that isn't shown neither", () => {
  expect(placeFor(screen, own, null, [foot(0, 300, 740), foot(0, 0, 0, 0)]).bottom).toBe(24);
});
