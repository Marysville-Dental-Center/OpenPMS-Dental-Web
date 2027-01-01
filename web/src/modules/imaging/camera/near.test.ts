// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import {
  edgesOf,
  type Found,
  type Gray,
  here,
  hintOf,
  movedBetween,
  nearest,
  Patience,
  type Place,
  wide,
} from "./near";

const tall = 96;

/** A made-up mouth, moved as a hand would: a dark opening with a row of teeth of different widths, and lips around it. `light`: how bright it is. */
function mouth(place: Place = here, { light = 1, seed = 1 } = {}): Gray {
  const g = new Float32Array(wide * tall);
  const turn = (place.deg * Math.PI) / 180;
  const teeth = Array.from({ length: 8 }, (_, i) => 0.075 + 0.02 * Math.sin(seed * 7.3 + i * 2.1));
  for (let j = 0; j < tall; j++) {
    for (let i = 0; i < wide; i++) {
      const X = i - wide / 2 - place.x * wide;
      const Y = j - tall / 2 - place.y * wide;
      const u = (X * Math.cos(turn) + Y * Math.sin(turn)) / place.zoom / wide;
      const v = (Y * Math.cos(turn) - X * Math.sin(turn)) / place.zoom / wide;
      const isOpen = (u / 0.36) ** 2 + (v / (0.15 + 0.01 * seed)) ** 2 < 1;
      const isLip = (u / 0.42) ** 2 + (v / 0.23) ** 2 < 1;
      let value = isOpen ? 0.15 : isLip ? 0.5 : 0.75;
      let from = -0.3;
      for (const [index, width] of teeth.entries()) {
        const middle = from + width / 2;
        const isTooth = Math.abs(u - middle) < width * 0.45 && v > -0.09 && v < 0.03 + 0.015 * Math.cos(index * seed);
        if (isOpen && isTooth) value = 0.9;
        from += width;
      }
      g[j * wide + i] = Math.min(1, value * light);
    }
  }
  return { g, w: wide, h: tall };
}
const look = (live: Gray, last: Found | null = null, earlier = mouth()) =>
  nearest(edgesOf(earlier), edgesOf(live), last);

test("the same view fits, also in other light", () => {
  for (const light of [1, 0.55]) {
    const found = look(mouth(here, { light }));
    expect(found.score).toBeGreaterThan(0.8);
    expect(hintOf(found)).toBe("hold");
  }
});

test("it says what is furthest off, and in the right direction", () => {
  expect(hintOf(look(mouth({ ...here, zoom: 0.88 })))).toBe("closer");
  expect(hintOf(look(mouth({ ...here, zoom: 1.13 })))).toBe("away");
  expect(hintOf(look(mouth({ ...here, x: 0.05, y: -0.03 })))).toBe("move");
  expect(hintOf(look(mouth({ ...here, deg: 5 })))).toBe("turn");
});

test("nobody is told to turn what is only too small, or what lies right and isn't alike", () => {
  const nearly: Found = { ...here, score: 0.6 };
  expect(hintOf({ ...nearly, zoom: 1.05 })).toBe("closer");
  expect(hintOf({ ...nearly, zoom: 0.95 })).toBe("away");
  expect(hintOf({ ...nearly, zoom: 1.05, x: 0.04 })).toBe("move");
  expect(hintOf({ ...nearly, x: 0.021, deg: 6 })).toBe("turn");
  expect(hintOf({ ...nearly, score: 0.4 })).toBe("bring");
});

test("a wall, and nothing at all, fit nothing", () => {
  const wall: Gray = { g: new Float32Array(wide * tall).fill(0.6), w: wide, h: tall };
  const grain: Gray = {
    g: Float32Array.from({ length: wide * tall }, (_, p) => ((p * 7919) % 101) / 101),
    w: wide,
    h: tall,
  };
  const none: Gray = { g: new Float32Array(wide * tall).fill(-1), w: wide, h: tall };
  for (const picture of [wall, grain, none]) expect(hintOf(look(picture))).toBe("bring");
});

test("a slow hand is followed from look to look", () => {
  let last: Found | null = null;
  for (let step = 10; step >= 0; step--)
    last = look(mouth({ x: 0.012 * step, y: 0, zoom: 1 + 0.015 * step, deg: step }), last);
  expect(last && hintOf(last)).toBe("hold");
});

test("it is taken after three good looks in a row, once, and not while the hand moves or just after Again", () => {
  const good: Found = { ...here, score: 0.9 };
  const off: Found = { ...good, x: 0.1 };
  const patience = new Patience();
  const looks = [good, good, off, good, good, good, good].map((found, at) => patience.look(found, 0, at));
  expect(looks).toEqual([false, false, false, false, false, true, false]);
  const shaking = new Patience();
  expect([0, 1, 2, 3].some((at) => shaking.look(good, 0.2, at))).toBe(false);
  const again = new Patience(1500);
  expect([0, 500, 1000, 1400].some((at) => again.look(good, 0, at))).toBe(false);
  expect([1500, 1700, 1900].map((at) => again.look(good, 0, at))).toEqual([false, false, true]);
});

test("how much a picture has moved since the last look", () => {
  expect(movedBetween(null, mouth())).toBe(1);
  expect(movedBetween(mouth(), mouth())).toBe(0);
  expect(movedBetween(mouth(), mouth({ ...here, x: 0.04 }))).toBeGreaterThan(0.03);
});
