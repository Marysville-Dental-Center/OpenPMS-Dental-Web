// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, test } from "vitest";
import { curveOf, type Filters, filtered, filterWords, median, NO_FILTERS } from "./filters";
import type { ViewerImage } from "./image";
import { asWindowsFilters } from "./trial/asWindowsApp.mjs";
import { type GrayWindow, sampleToByte, windowSteps } from "./window";

/** Always the same numbers, as if thrown. */
function dice(seed: number) {
  let state = seed;
  return () => {
    state = (Math.imul(state, 1_103_515_245) + 12_345) >>> 0;
    return state / 2 ** 32;
  };
}
/** Bright bodies on dark, with noise and some lost points, so that no filter finds it flat. */
function madeUp(width: number, height: number, bits: number, kind: ViewerImage["kind"], seed = 7): ViewerImage {
  const next = dice(seed);
  const most = 2 ** bits - 1;
  const samples = Array.from({ length: width * height }, (_, at) => {
    const [x, y] = [at % width, Math.floor(at / width)];
    const body = Math.hypot(x / width - 0.4, y / height - 0.5) < 0.3 ? 0.7 : 0.25;
    const noise = (next() - 0.5) * 0.15;
    return Math.round(most * (next() < 0.02 ? next() : Math.min(1, Math.max(0, body + noise))));
  });
  const pixels = bits > 8 ? Uint16Array.from(samples) : Uint8Array.from(samples);
  return { width, height, pixels, bitsStored: bits, photometric: "MONOCHROME2", kind };
}

/** As it is on the screen: with the window, if it isn't in it yet, and the curve. */
function shown(image: ViewerImage, window: GrayWindow, filters: Filters): number[] {
  const { image: now, isWindowed } = filtered(image, window, filters);
  const steps = windowSteps(now, isWindowed ? { min: 0, max: 255 } : window);
  const curve = curveOf(filters);
  return Array.from(now.pixels, (sample) => curve[sampleToByte(sample, steps)] as number);
}
/** The same by the lines of the Windows app. */
function expected(image: ViewerImage, window: GrayWindow, filters: Filters): number[] {
  const { width, height, bitsStored, kind } = image;
  const bits = bitsStored <= 8 ? 8 : bitsStored <= 12 ? 12 : 16;
  const isDicom = kind === "dicom";
  const moved = isDicom ? image.pixels.map((one) => one << (bits - bitsStored)) : image.pixels;
  const steps = windowSteps({ ...image, bitsStored: isDicom ? bits : bitsStored }, window);
  const windowOf = (one: number) => sampleToByte(one, steps);
  return Array.from(asWindowsFilters(moved, { width, height, bits, isDicom }, filters, windowOf));
}

const sets: [string, Partial<Filters>][] = [
  ["nothing", {}],
  ["smooth low", { smooth: "Low" }],
  ["smooth high", { smooth: "High" }],
  ["sharpen", { sharpen: 40 }],
  ["sharpen at its most", { sharpen: 100 }],
  ["auto contrast", { isAutoContrast: true }],
  ["gamma and invert", { gamma: 0.9, isInverted: true }],
  ["all", { gamma: 1.3, sharpen: 65, smooth: "High", isAutoContrast: true, isInverted: true }],
];
describe.each([
  ["a DICOM image of 8 bits", madeUp(61, 47, 8, "dicom")],
  ["a DICOM image of 12 bits", madeUp(61, 47, 12, "dicom")],
  ["a DICOM image of 14 bits", madeUp(61, 47, 14, "dicom")],
  ["a DICOM image of 16 bits", madeUp(47, 61, 16, "dicom")],
  ["a picture of 8 bits", madeUp(61, 47, 8, "picture")],
  ["a picture of 16 bits", madeUp(61, 47, 16, "picture")],
  ["a picture smaller than the tiles", madeUp(5, 3, 8, "picture")],
  ["one point", madeUp(1, 1, 12, "dicom")],
])("%s", (_, image) => {
  test.each(sets)("%s: each point as in the Windows app", (_name, set) => {
    const filters = { ...NO_FILTERS, ...set };
    for (const window of [
      { min: 0, max: 0 },
      { min: 25, max: 230 },
    ])
      expect(shown(image, window, filters)).toEqual(expected(image, window, filters));
  });
});

// tests/ImagingTests/ImageAdjustTests.cs of the Windows app, with its numbers.
const gray = (width: number, height: number, of: (x: number, y: number) => number): ViewerImage => ({
  width,
  height,
  pixels: Uint8Array.from({ length: width * height }, (_, at) => of(at % width, Math.floor(at / width))),
  bitsStored: 8,
  photometric: "MONOCHROME2",
  kind: "picture",
});
const ALL = { min: 0, max: 255 };
const look = (image: ViewerImage, set: Partial<Filters>) => shown(image, ALL, { ...NO_FILTERS, ...set });

test("invert and gamma", () => {
  const grays = gray(4, 1, (x) => [0, 64, 128, 255][x] ?? 0);
  expect(look(grays, { isInverted: true })).toEqual([255, 191, 127, 0]);
  expect(look(grays, { gamma: 2 })).toEqual([0, 128, 181, 255]);
  // Gamma 0 is none.
  expect(look(grays, { gamma: 0 })).toEqual([0, 64, 128, 255]);
});

test("smoothing takes a single point of noise away and keeps an edge", () => {
  expect(
    new Set(
      look(
        gray(9, 9, (x, y) => (x === 4 && y === 4 ? 255 : 100)),
        { smooth: "Low" },
      ),
    ),
  ).toEqual(new Set([100]));
  const edge = gray(9, 9, (x) => (x < 4 ? 20 : 220));
  expect(look(edge, { smooth: "High" })).toEqual(Array.from(edge.pixels));
});

test("sharpening raises the contrast at an edge and nowhere else", () => {
  const sharp = look(
    gray(40, 10, (x) => (x < 20 ? 80 : 160)),
    { sharpen: 100 },
  );
  expect(sharp[5 * 40 + 19]).toBeLessThan(80);
  expect(sharp[5 * 40 + 20]).toBeGreaterThan(160);
  expect(sharp[5 * 40 + 2]).toBe(80);
});

test("the median of samples that lie far apart", () => {
  const next = dice(3);
  const samples = Uint16Array.from({ length: 30 * 20 }, () => Math.floor(next() ** 4 * 65_536));
  for (const radius of [1, 2]) {
    const result = median(samples, 30, 20, radius);
    for (const [x, y] of [
      [0, 0],
      [29, 19],
      [13, 7],
    ] as const) {
      const around: number[] = [];
      for (let dy = -radius; dy <= radius; dy++)
        for (let dx = -radius; dx <= radius; dx++)
          around.push(samples[Math.min(19, Math.max(0, y + dy)) * 30 + Math.min(29, Math.max(0, x + dx))] ?? 0);
      expect(result[y * 30 + x]).toBe(around.sort((a, b) => a - b)[around.length >> 1]);
    }
  }
});

test("in words", () => {
  expect(filterWords(NO_FILTERS)).toEqual([]);
  expect(filterWords({ gamma: 1.2, sharpen: 40, smooth: "Low", isAutoContrast: true, isInverted: true })).toEqual([
    "gamma 1.20",
    "sharpen 40",
    "smooth low",
    "auto contrast",
    "inverted",
  ]);
});
