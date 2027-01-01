// SPDX-License-Identifier: AGPL-3.0-or-later
// Brightness and contrast, as the Windows app (Open PMS - Dental) does them. Each function names the place its rule comes from.
import type { ViewerImage } from "./image";

/** The darkest and the brightest gray shown, as they are stored with the image: normally 0 to 255, whatever the image's depth. */
export type GrayWindow = { min: number; max: number };

/**
 * A window made ready for one image, in whole numbers on the scale of its samples. The shader in renderer.ts and sampleToByte
 * below do the same with it, so what is tested here is what is drawn.
 */
export type WindowSteps = {
  /** The sample is divided by this first, and rounded. */
  divisor: number;
  /** Less than this is black. */
  blackBelow: number;
  /** More than this is white. */
  whiteAbove: number;
  /** In between: 255 * (sample - low) / span, rounded half to even. */
  low: number;
  span: number;
};

/** OpenPmsDentalBusiness/Imaging/BitmapDicom.cs, DicomHelper.ClampWindowing. */
export function clampWindowing(value: number): number {
  return Math.min(255, Math.max(0, value));
}

/** BitmapDicom.cs, DicomHelper.GetWindowingOnDisplayScale: what is above 255 was stored on the older scale of 0 to 4095. */
export function onDisplayScale(value: number): number {
  return clampWindowing(value > 255 ? Math.trunc(value / 16) : value);
}

export function windowSteps(
  image: Pick<ViewerImage, "pixels" | "bitsStored" | "kind">,
  window: GrayWindow,
): WindowSteps {
  return image.kind === "picture"
    ? pictureSteps(image.bitsStored, window)
    : dicomSteps(image.pixels instanceof Uint8Array ? 8 : 16, image.bitsStored, window);
}

/** BitmapDicom.cs, DicomHelper.ApplyWindowing and GetRawPerWindowingStep. */
function dicomSteps(bitsAllocated: 8 | 16, bitsStored: number, window: GrayWindow): WindowSteps {
  // The Windows app's reader first moves other depths up to 12 or 16 bits and then divides by 16 or 256
  // (DicomImageReader.cs, GetGrayBitsShown and ReadGray). Both together are one division by this.
  const perStep = 2 ** (bitsStored - 8);
  let min = onDisplayScale(window.min);
  let max = onDisplayScale(window.max);
  // 0 as the upper end means that no window was ever set.
  if (max === 0) [min, max] = [0, 255];
  const low = min * perStep;
  const high = max * perStep;
  // 8-bit samples are only cut at the window: 255 * sample / 255 leaves them as they are.
  if (bitsAllocated === 8) return { divisor: 1, blackBelow: low, whiteAbove: high, low: 0, span: 255 };
  // A window of one value has nothing to divide by: the value itself is white.
  if (min === max) return { divisor: 1, blackBelow: low, whiteAbove: low - 1, low: 0, span: 255 };
  return { divisor: 1, blackBelow: low, whiteAbove: high, low, span: high - low };
}

/**
 * OpenPmsDentalBusiness/Imaging/ImageHelper.cs, ApplyColorSettings. It differs from DICOM: values above 255 count as 255, and
 * the ends of the window themselves are black and white already. The Windows app opens a 16-bit PNG at 8 bits
 * (docs/specs/xray-16bit-originals.md, section 1): 65535 becomes 255, and what lies between is divided by 257 and rounded.
 */
function pictureSteps(bitsStored: number, window: GrayWindow): WindowSteps {
  const divisor = Math.round((2 ** bitsStored - 1) / 255);
  const min = clampWindowing(window.min);
  const max = clampWindowing(window.max);
  if (window.max === 0 || (min === 0 && max === 255))
    return { divisor, blackBelow: 0, whiteAbove: 255, low: 0, span: 255 };
  return { divisor, blackBelow: min + 1, whiteAbove: max - 1, low: min, span: Math.max(1, max - min) };
}

/** The gray on the screen, 0 to 255, for one sample. The shader has the same lines. */
export function sampleToByte(sample: number, steps: WindowSteps): number {
  const value = Math.floor((sample + (steps.divisor >> 1)) / steps.divisor);
  if (value < steps.blackBelow) return 0;
  if (value > steps.whiteAbove) return 255;
  return divideHalfToEven(255 * (value - steps.low), steps.span);
}

/**
 * Math.Round of .NET rounds halves to the even neighbor. In whole numbers this is exact, while the division of a graphics card
 * may be a little off and would then fall on the other side of a half.
 */
function divideHalfToEven(dividend: number, divisor: number): number {
  const twice = 2 * dividend + divisor;
  const rounded = Math.floor(twice / (2 * divisor));
  return twice % (2 * divisor) === 0 && rounded % 2 === 1 ? rounded - 1 : rounded;
}

export type Levels = { brightness: number; contrast: number };

/** OpenPmsDentalBusiness/Imaging/ImageEnhance.cs, ToWindowing. Brightness -100 to 100, contrast 0 to 100. */
export function windowOfLevels({ brightness, contrast }: Levels): GrayWindow {
  const center = 127.5 - clamp(brightness, -100, 100) * 1.275;
  const width = 255 * 4 ** (-clamp(contrast, 0, 100) / 100);
  const min = clamp(roundHalfToEven(center - width / 2), 0, 254);
  return { min, max: clamp(roundHalfToEven(center + width / 2), min + 1, 255) };
}

/** ImageEnhance.cs, FromWindowing: the nearest pair, as not every window has an exact one. */
export function levelsOfWindow(window: GrayWindow): Levels {
  const { min, max } = window.max === 0 ? { min: 0, max: 255 } : window;
  const width = Math.max(1, max - min);
  const contrast = clamp(roundHalfToEven((-100 * Math.log(width / 255)) / Math.log(4)), 0, 100);
  return { brightness: clamp(roundHalfToEven((127.5 - (min + max) / 2) / 1.275), -100, 100), contrast };
}

function clamp(value: number, low: number, high: number): number {
  return Math.max(low, Math.min(high, value));
}

export function roundHalfToEven(value: number): number {
  const floor = Math.floor(value);
  const rest = value - floor;
  const rounded = rest > 0.5 || (rest === 0.5 && floor % 2 !== 0) ? floor + 1 : floor;
  return rounded + 0; // no -0
}
