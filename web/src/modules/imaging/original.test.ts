// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { graysOf } from "./original";

const picture = { width: 3, height: 1, bitsStored: 8, photometric: "MONOCHROME2", kind: "picture" } as const;
const graysIn = (points: Uint8ClampedArray) => [...points].filter((_, at) => at % 4 === 0);

test("each sample becomes one gray, in all three colors and dense", () => {
  const points = graysOf({ ...picture, pixels: new Uint8Array([0, 90, 255]) }, { min: 0, max: 255 });
  expect([...points]).toEqual([0, 0, 0, 255, 90, 90, 90, 255, 255, 255, 255, 255]);
});

test("a picture of 16 bits is brought to 8, and a DICOM image keeps its window", () => {
  const deep = { ...picture, bitsStored: 16, pixels: new Uint16Array([0, 257 * 90, 65535]) };
  expect(graysIn(graysOf(deep, { min: 0, max: 255 }))).toEqual([0, 90, 255]);
  const dicom = { ...picture, kind: "dicom", bitsStored: 12, pixels: new Uint16Array([160, 1600, 4000]) } as const;
  expect(graysIn(graysOf(dicom, { min: 50, max: 150 }))).toEqual([0, 128, 255]);
});
