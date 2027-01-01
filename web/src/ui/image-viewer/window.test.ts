// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import type { ViewerImage } from "./image";
import { clampWindowing, levelsOfWindow, onDisplayScale, sampleToByte, windowOfLevels, windowSteps } from "./window";

type Kind = Pick<ViewerImage, "pixels" | "bitsStored" | "kind">;
const dicom8: Kind = { pixels: new Uint8Array(), bitsStored: 8, kind: "dicom" };
const dicom = (bitsStored: number): Kind => ({ pixels: new Uint16Array(), bitsStored, kind: "dicom" });
const picture8: Kind = { pixels: new Uint8Array(), bitsStored: 8, kind: "picture" };
const grays = (image: Kind, min: number, max: number, samples: number[]) => {
  const steps = windowSteps(image, { min, max });
  return samples.map((sample) => sampleToByte(sample, steps));
};
const all = (bits: number) => Array.from({ length: 2 ** bits }, (_, sample) => sample);

// The numbers of the next five tests stand in the Windows app's own tests: M2IMGTests/WindowingTests.cs and
// DicomReaderTests/LegacyWindowingTests.cs.
test("16 bit over the full range, and through a window", () => {
  expect(grays(dicom(16), 0, 255, [0, 4096, 32768, 40000, 60000, 65535])).toEqual([0, 16, 128, 156, 234, 255]);
  expect(grays(dicom(16), 100, 200, [25599, 25600, 37120, 46080, 51200, 51456])).toEqual([0, 0, 115, 204, 255, 255]);
});

test("values above 255 are on the older scale of 0 to 4095", () => {
  expect([-7, 0, 100, 255, 256, 1600, 2400, 4095, 4096, 65535].map(onDisplayScale)).toEqual([
    0, 0, 100, 255, 16, 100, 150, 255, 255, 255,
  ]);
  expect(grays(dicom(12), 1600, 2400, all(12))).toEqual(grays(dicom(12), 100, 150, all(12)));
});

test("a window that was never set is the full range", () => {
  for (const image of [dicom(12), dicom(16), picture8]) {
    expect(grays(image, 0, 0, all(8))).toEqual(grays(image, 0, 255, all(8)));
  }
});

test("a window of one value", () => {
  expect(grays(dicom(16), 100, 100, [0, 25600, 25700, 65535])).toEqual([0, 255, 255, 255]);
  expect(grays(dicom(12), 4095, 4095, [0, 4080, 4095])).toEqual([0, 255, 255]);
});

test("a picture that isn't DICOM: above 255 counts as 255, and the ends are black and white", () => {
  expect([-5, 128, 256, 4095].map(clampWindowing)).toEqual([0, 128, 255, 255]);
  expect(grays(picture8, 10, 300, [10, 200, 255])).toEqual([0, 198, 255]);
  expect(grays(picture8, 100, 100, [99, 100, 101])).toEqual([0, 0, 255]);
});

test("8-bit DICOM is cut at the window and not stretched, unless its samples stand in 16-bit words", () => {
  expect(grays(dicom8, 30, 200, [29, 30, 115, 200, 201])).toEqual([0, 30, 115, 200, 255]);
  expect(grays(dicom(8), 30, 200, [29, 30, 115, 200, 201])).toEqual([0, 0, 128, 255, 255]);
});

test("a 16-bit picture that isn't DICOM is taken at 8 bits, never more than one step from the Windows app", () => {
  const picture16: Kind = { pixels: new Uint16Array(), bitsStored: 16, kind: "picture" };
  // Seen in the Windows app with a made-up PNG.
  const seen = [[127, 1], [511, 2], [1000, 4], [20000, 78], [32767, 128], [40000, 156], [65280, 254], [65407, 254], [65535, 255]] as const; // biome-ignore format: a table
  const ours = grays(
    picture16,
    0,
    255,
    seen.map(([sample]) => sample),
  );
  expect(ours).toEqual([0, 2, 4, 78, 127, 156, 254, 255, 255]);
  for (const [index, [, gray]] of seen.entries()) expect(Math.abs((ours[index] ?? -9) - gray)).toBeLessThanOrEqual(1);
});

/** The Windows app's way, with 32-bit floats: first up to 12 or 16 bits, then down to 0 to 255, then Math.Round of .NET. */
function withFloats(sample: number, bitsStored: number, min: number, max: number): number {
  const f = Math.fround;
  const shown = bitsStored <= 8 ? 8 : bitsStored <= 12 ? 12 : 16;
  const value = f((sample << (shown - bitsStored)) / { 8: 1, 12: 16, 16: 256 }[shown]);
  if (value < min) return 0;
  if (value > max) return 255;
  const gray = f(f(255 * f(value - min)) / f(max - min));
  const near = Math.round(gray);
  return gray % 1 === 0.5 && near % 2 === 1 ? near - 1 : near;
}

test("every sample of every depth is the gray that the Windows app's floats give", () => {
  for (const bitsStored of [8, 9, 10, 11, 12, 13, 14, 15, 16]) {
    for (const [min, max] of [
      [0, 255],
      [25, 230],
      [40, 41],
      [0, 2],
      [100, 228],
      [3, 254],
    ] as const) {
      const steps = windowSteps(dicom(bitsStored), { min, max });
      const wrong = all(bitsStored).filter(
        (sample) => sampleToByte(sample, steps) !== withFloats(sample, bitsStored, min, max),
      );
      expect(wrong, `${bitsStored} bit, ${min} to ${max}`).toEqual([]);
    }
  }
});

test("halves go to the even neighbor", () => {
  // 255 * 1 / 2 = 127.5 and 255 * 3 / 6 = 127.5; 255 * 1 / 102 = 2.5
  expect(grays(dicom(8), 0, 2, [1])).toEqual([128]);
  expect(grays(dicom(8), 0, 102, [1])).toEqual([2]);
});

test("brightness and contrast are a window", () => {
  expect(windowOfLevels({ brightness: 0, contrast: 0 })).toEqual({ min: 0, max: 255 });
  expect(windowOfLevels({ brightness: 0, contrast: 100 })).toEqual({ min: 96, max: 159 });
  expect(windowOfLevels({ brightness: 100, contrast: 100 })).toEqual({ min: 0, max: 32 });
  expect(windowOfLevels({ brightness: -100, contrast: 100 }).max).toBe(255);
  expect(windowOfLevels({ brightness: 400, contrast: -3 })).toEqual(windowOfLevels({ brightness: 100, contrast: 0 }));
});

test("the nearest brightness and contrast of a window", () => {
  for (const brightness of [-30, 0, 20]) {
    for (const contrast of [0, 40, 60, 80]) {
      // A window has whole grays, so the pair may come back one off: this is why the viewer remembers what was chosen.
      const { min, max } = windowOfLevels({ brightness, contrast });
      if (min === 0 || max === 255) continue;
      const back = levelsOfWindow({ min, max });
      expect(Math.abs(back.brightness - brightness)).toBeLessThanOrEqual(1);
      expect(Math.abs(back.contrast - contrast)).toBeLessThanOrEqual(1);
    }
  }
  expect(levelsOfWindow({ min: 0, max: 0 })).toEqual({ brightness: 0, contrast: 0 });
});
