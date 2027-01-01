// SPDX-License-Identifier: AGPL-3.0-or-later
// After ImportWindowBitDepthTests.cs and WindowingTests.cs of the Windows app, with their made-up images.
import { expect, test } from "vitest";
import { firstWindow } from "./firstWindow";

const [WIDTH, HEIGHT] = [1600, 1200];
/** A tenth is black. Of the rest 70 % is soft tissue around 0.4 of the range and 30 % enamel around 0.75, without any noise. */
const radiograph = (() => {
  const bell = (x: number, center: number, width: number) => Math.exp(-((x - center) ** 2) / (2 * width ** 2));
  const density = Array.from({ length: 4096 }, (_, gray) => {
    const x = gray / 4095;
    return 0.7 * bell(x, 0.4, 0.1) + 0.3 * (0.1 / 0.06) * bell(x, 0.75, 0.06);
  });
  const total = density.reduce((sum, one) => sum + one, 0);
  const counts = density.map((one, gray) => (gray === 0 ? 0 : Math.round((WIDTH * HEIGHT * 0.9 * one) / total)));
  const pixels = new Uint16Array(WIDTH * HEIGHT);
  let at = pixels.length - counts.reduce((sum, one) => sum + one, 0);
  for (const [gray, count] of counts.entries()) {
    pixels.fill(gray, at, at + count);
    at += count;
  }
  return pixels;
})();
const positive = "MONOCHROME2";
const negative = "MONOCHROME1";

test("a radiograph of 12 bits shows from its soft tissue to its enamel, as in the Windows app", () => {
  expect(firstWindow({ pixels: radiograph, bitsStored: 12, photometric: positive })).toEqual({ min: 50, max: 220 });
});

test("the same with 9 to 11 bits, or without odd grays, comes out within 2 of it", () => {
  const near = (pixels: Uint16Array, bitsStored: number) => {
    const { min, max } = firstWindow({ pixels, bitsStored, photometric: positive });
    expect(Math.abs(min - 50)).toBeLessThanOrEqual(2);
    expect(Math.abs(max - 220)).toBeLessThanOrEqual(2);
  };
  for (const bits of [11, 10, 9])
    near(
      radiograph.map((gray) => gray >> (12 - bits)),
      bits,
    );
  near(
    radiograph.map((gray) => gray & ~1),
    12,
  );
});

test("a negative has the same two ends, the darker one first, wherever its black is", () => {
  const turned = radiograph.map((gray) => 4095 - gray);
  const mirrored = { min: 35, max: 205 };
  expect(firstWindow({ pixels: turned, bitsStored: 12, photometric: negative })).toEqual(mirrored);
  const withBlackAtZero = radiograph.map((gray) => (gray === 0 ? 0 : 4095 - gray));
  expect(firstWindow({ pixels: withBlackAtZero, bitsStored: 12, photometric: negative })).toEqual(mirrored);
});

test("the ends are where a gray has fewer than 150 points", () => {
  const pixels = new Uint16Array(20_000 + 801 * 200 + 300);
  let at = 20_000;
  for (let gray = 1600; gray <= 2400; gray++) {
    pixels.fill(gray, at, at + 200);
    at += 200;
  }
  pixels.fill(2000, at);
  expect(firstWindow({ pixels, bitsStored: 12, photometric: positive })).toEqual({ min: 99, max: 150 });
});

test("all grays show of 8 bits, of more than 12, and where the ends would be too close", () => {
  const all = { min: 0, max: 255 };
  expect(firstWindow({ pixels: new Uint8Array([1, 2]), bitsStored: 8, photometric: positive })).toEqual(all);
  expect(firstWindow({ pixels: radiograph.map((gray) => gray >> 4), bitsStored: 8, photometric: positive })).toEqual(
    all,
  );
  expect(firstWindow({ pixels: radiograph, bitsStored: 16, photometric: positive })).toEqual(all);
  const small = radiograph.filter((_, at) => at % 20 === 0);
  expect(firstWindow({ pixels: small, bitsStored: 12, photometric: positive })).toEqual(all);
  expect(firstWindow({ pixels: new Uint16Array(400), bitsStored: 12, photometric: positive })).toEqual(all);
  expect(firstWindow({ pixels: new Uint16Array(400).fill(2000), bitsStored: 12, photometric: positive })).toEqual(all);
});
