// SPDX-License-Identifier: AGPL-3.0-or-later
// The first brightness and contrast of a DICOM image, worked out from its own grays (docs/image-viewer.md, "The first window").
import type { ViewerImage } from "./image";
import type { GrayWindow } from "./window";

const ALL_GRAYS: GrayWindow = { min: 0, max: 255 };
/** The grays are counted on the scale of 12 bits. */
const GRAYS = 4096;
/** So many points of a gray belong to the picture. Fewer are noise at its ends. */
const ENOUGH = 150;
/** As far from the end of the scale the gray that there is most of is the black around the teeth. */
const NEAR_END = 100;
/** Ends that are closer to each other would leave little more than black and white of an X-ray. Small images have so few points of each gray. */
const NARROWEST = 20;

/**
 * OpenPmsDentalBusiness/Imaging/BitmapDicom.cs, DicomHelper.CalculateWindowingOnImport: from the gray that most of the picture has, black left
 * out, down and up to the first that hardly any point has. Of 8 bits, and of more than 12, all grays show. Different from there: all grays show
 * too where the two ends would be too close, and `min` is the darker end also of a negative, whose black may be at the upper end.
 */
export function firstWindow({
  pixels,
  bitsStored,
  photometric,
}: Pick<ViewerImage, "pixels" | "bitsStored" | "photometric">): GrayWindow {
  if (pixels instanceof Uint8Array || bitsStored <= 8 || bitsStored > 12) return ALL_GRAYS;
  const up = 12 - bitsStored;
  const counts = new Uint32Array(GRAYS);
  let bits = 0;
  for (const pixel of pixels) {
    const gray = (pixel << up) & (GRAYS - 1);
    counts[gray] = (counts[gray] as number) + 1;
    bits |= gray;
  }
  const step = stepOf(bits);
  const black = mostOf(counts);
  if (black < NEAR_END || (photometric === "MONOCHROME1" && black >= GRAYS - NEAR_END)) counts[black] = 0;
  const peak = mostOf(counts);
  const min = endFrom(counts, peak, -step) ?? ALL_GRAYS.min;
  const max = endFrom(counts, peak, step) ?? ALL_GRAYS.max;
  return max - min >= NARROWEST ? { min, max } : ALL_GRAYS;
}

/**
 * GetHistogramStep: fewer bits leave grays between that no point can have, so the count goes from one that can to the next. The lowest bit of any
 * point says how far that is, at most 8.
 */
const stepOf = (bits: number): number => (bits === 0 ? 1 : Math.min(bits & -bits, 8));

/** GetIndexForValue: the lowest of those that most points have. */
const mostOf = (counts: Uint32Array): number =>
  counts.reduce((most, count, gray) => (count > (counts[most] as number) ? gray : most), 0);

/** GetWindowingMin and GetWindowingMax, on the scale of 0 to 255. */
function endFrom(counts: Uint32Array, peak: number, step: number): number | undefined {
  const enough = ENOUGH * Math.abs(step);
  for (let gray = peak; gray >= 0 && gray < GRAYS; gray += step)
    if ((counts[gray] as number) < enough) return Math.trunc(gray / 16);
  return undefined;
}
