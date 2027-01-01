// SPDX-License-Identifier: AGPL-3.0-or-later
// Parts of this file come from Open PMS - Dental, OpenPmsDentalBusiness/Imaging/ImageAdjust.cs; each function names its own there.
// Noise reduction, local contrast, sharpening, gamma and invert, as the Windows app does them: the same order, the same rounding, and its
// 32-bit floats where it has them. Of a DICOM image the first and the third work on the samples themselves, before the window.
import type { ViewerImage } from "./image";
import { type GrayWindow, roundHalfToEven, sampleToByte, windowSteps } from "./window";

/** What is stored with an image beside its window. */
export type Filters = {
  /** 0.5 to 2. Above 1 the middle grays get lighter. */
  gamma: number;
  /** 0 to 100. */
  sharpen: number;
  smooth: "Off" | "Low" | "High";
  isAutoContrast: boolean;
  isInverted: boolean;
};
export const NO_FILTERS: Filters = { gamma: 1, sharpen: 0, smooth: "Off", isAutoContrast: false, isInverted: false };

/** HasGamma: nearer to 1 it changes nothing, and 0 or less is none. */
const hasGamma = ({ gamma }: Filters) => gamma > 0 && Math.abs(gamma - 1) >= 0.005;

/** In words for the line below the image, as Describe of ImageEnhance.cs has them. */
export function filterWords(filters: Filters): string[] {
  return [
    hasGamma(filters) ? `gamma ${filters.gamma.toFixed(2)}` : "",
    filters.sharpen > 0 ? `sharpen ${filters.sharpen}` : "",
    filters.smooth !== "Off" ? `smooth ${filters.smooth.toLowerCase()}` : "",
    filters.isAutoContrast ? "auto contrast" : "",
    filters.isInverted ? "inverted" : "",
  ].filter(Boolean);
}

// ---- Gamma and invert: a table, which the graphics card looks up -------------------------------------------------------------------------

/** FilterPlane, its last step. */
export function curveOf(filters: Filters): Uint8Array {
  const gamma = hasGamma(filters) ? Math.max(0.1, Math.min(10, filters.gamma)) : 1;
  return Uint8Array.from({ length: 256 }, (_, gray) => {
    const value = 255 * (gray / 255) ** (1 / gamma);
    return toByte(filters.isInverted ? 255 - value : value);
  });
}

// ---- The others: each point by those around it ------------------------------------------------------------------------------------------

/** Whether there is anything to calculate beside the curve. */
export const isAmongNeighbors = ({ sharpen, smooth, isAutoContrast }: Filters): boolean =>
  sharpen > 0 || smooth !== "Off" || isAutoContrast;

/** A picture to draw in place of the image. Once `isWindowed`, its window is in it already. */
export type Filtered = { image: ViewerImage; isWindowed: boolean };

/** WindowDicom for DICOM; FilterPlane after the window for any other. Without the curve. */
export function filtered(
  image: ViewerImage,
  window: GrayWindow,
  filters: Filters,
  raw: typeof beforeWindow = beforeWindow,
): Filtered {
  const { width, height } = image;
  const { isAutoContrast } = filters;
  if (image.kind === "dicom") {
    const smooth = raw(image, filters);
    if (!isAutoContrast) return { image: smooth, isWindowed: false };
    return asPlane(image, localContrast(windowed(smooth, window), width, height));
  }
  let plane = windowed(image, window);
  if (filters.smooth !== "Off") plane = median(plane, width, height, radiusOf(filters));
  if (isAutoContrast) plane = localContrast(plane, width, height);
  if (filters.sharpen > 0) plane = sharpened(plane, width, height, amountOf(filters), 255);
  return asPlane(image, plane);
}

/** What the result depends on, as a name. The window only where it is in it. */
export const nameOf = ({ kind }: ViewerImage, window: GrayWindow, filters: Filters): string =>
  JSON.stringify([
    filters.smooth,
    filters.sharpen,
    filters.isAutoContrast,
    kind !== "dicom" || filters.isAutoContrast ? [window.min, window.max] : [],
  ]);

/** `filtered`, that keeps of the last image what doesn't depend on the window, for whoever moves it. */
export function filterOf(image: ViewerImage): (window: GrayWindow, filters: Filters) => Filtered {
  let last: { name: string; raw: ViewerImage } | null = null;
  const keeping = (_: ViewerImage, filters: Filters) => {
    const name = `${filters.smooth} ${filters.sharpen}`;
    if (last?.name !== name) last = { name, raw: beforeWindow(image, filters) };
    return last.raw;
  };
  return (window, filters) => filtered(image, window, filters, keeping);
}

/** Smoothing and sharpening of DICOM's samples, which don't depend on the window. */
export function beforeWindow(image: ViewerImage, filters: Filters): ViewerImage {
  const { width, height, bitsStored } = image;
  if (filters.smooth === "Off" && filters.sharpen <= 0) return image;
  // GetGrayBitsShown and ReadGray of DicomImageReader.cs: other depths are moved up to 12 or 16 bits before anything else.
  const bitsShown = bitsStored <= 8 ? 8 : bitsStored <= 12 ? 12 : 16;
  let pixels =
    bitsShown === bitsStored ? image.pixels : image.pixels.map((sample) => sample << (bitsShown - bitsStored));
  if (filters.smooth !== "Off") pixels = median(pixels, width, height, radiusOf(filters));
  if (filters.sharpen > 0) pixels = sharpened(pixels, width, height, amountOf(filters), 2 ** bitsShown - 1);
  return { ...image, pixels, bitsStored: bitsShown };
}

const radiusOf = ({ smooth }: Filters) => (smooth === "Low" ? 1 : 2);
/** SHARPEN_AMOUNT_MAX. */
const amountOf = ({ sharpen }: Filters) => (Math.min(100, sharpen) / 100) * 1.5;

function windowed(image: ViewerImage, window: GrayWindow): Uint8Array {
  const steps = windowSteps(image, window);
  const grays = Uint8Array.from({ length: 2 ** image.bitsStored }, (_, sample) => sampleToByte(sample, steps));
  const { pixels } = image;
  const plane = new Uint8Array(pixels.length);
  for (let at = 0; at < plane.length; at++) plane[at] = grays[pixels[at] as number] as number;
  return plane;
}
const asPlane = ({ width, height, photometric, spacing }: ViewerImage, pixels: Uint8Array): Filtered => ({
  image: { width, height, pixels, bitsStored: 8, photometric, kind: "picture", ...(spacing && { spacing }) },
  isWindowed: true,
});

type Samples = Uint8Array | Uint16Array;
const sameKind = <S extends Samples>(samples: S): S =>
  (samples instanceof Uint8Array ? new Uint8Array(samples.length) : new Uint16Array(samples.length)) as S;

/** So many values of a sample are counted together, to step over those that no point has. */
const GROUP = 4;

/**
 * Median and MedianUshort: the middle one of the 9 or 25 points around each. Beyond the edge the last row or column counts again. The Windows
 * app sorts them anew for each point. Here it is counted how often each value is there, and from one point to the next only one column goes
 * and one comes, so that it is quick enough for a panoramic image; the result is the same.
 */
export function median<S extends Samples>(samples: S, width: number, height: number, radius: number): S {
  const result = sameKind(samples);
  const most = samples instanceof Uint8Array ? 256 : 65_536;
  const counts = new Uint8Array(most);
  const groups = new Uint8Array(most >> GROUP);
  const side = 2 * radius + 1;
  const middle = (side * side) >> 1;
  const rows = new Int32Array(side);
  const columns = Int32Array.from({ length: width + side }, (_, at) => Math.max(0, Math.min(width - 1, at - radius)));
  for (let y = 0; y < height; y++) {
    for (let at = 0; at < side; at++) rows[at] = Math.max(0, Math.min(height - 1, y + at - radius)) * width;
    counts.fill(0);
    groups.fill(0);
    // The middle value, and how many are smaller.
    let value = 0;
    let smaller = 0;
    const count = (column: number, by: 1 | -1) => {
      for (let at = 0; at < side; at++) {
        const sample = samples[(rows[at] as number) + column] as number;
        counts[sample] = (counts[sample] as number) + by;
        groups[sample >> GROUP] = (groups[sample >> GROUP] as number) + by;
        if (sample < value) smaller += by;
      }
    };
    for (let at = 0; at < side - 1; at++) count(columns[at] as number, 1);
    for (let x = 0; x < width; x++) {
      if (x > 0) count(columns[x - 1] as number, -1);
      count(columns[x + side - 1] as number, 1);
      while (smaller > middle) {
        if (value % (1 << GROUP) === 0 && groups[(value >> GROUP) - 1] === 0) value -= 1 << GROUP;
        else smaller -= counts[--value] as number;
      }
      while (smaller + (counts[value] as number) <= middle) {
        if (value % (1 << GROUP) === 0 && groups[value >> GROUP] === 0) value += 1 << GROUP;
        else smaller += counts[value++] as number;
      }
      result[y * width + x] = value;
    }
  }
  return result;
}

/** UnsharpMask, and the second part of FilterBeforeWindow: each point, and more of what it differs from its surroundings. */
export function sharpened<S extends Samples>(
  samples: S,
  width: number,
  height: number,
  amount: number,
  most: number,
): S {
  const result = sameKind(samples);
  const around = blurred(samples, width, height);
  for (let at = 0; at < samples.length; at++) {
    const sample = samples[at] as number;
    const value = sample + amount * Math.fround(sample - (around[at] as number));
    result[at] = Math.max(0, Math.min(most, roundHalfToEven(value)));
  }
  return result;
}

/** SHARPEN_SIGMA. */
const SIGMA = 1.5;
const REACH = Math.ceil(3 * SIGMA);
/** GaussianBlur, GaussianBlurFloat. */
const WEIGHTS = (() => {
  const exact = Array.from({ length: 2 * REACH + 1 }, (_, at) => Math.exp(-((at - REACH) ** 2) / (2 * SIGMA * SIGMA)));
  const sum = exact.reduce((all, one) => all + one, 0);
  return Float32Array.from(exact, (one) => Math.fround(one) / sum);
})();

function blurred(samples: Samples, width: number, height: number): Float32Array {
  const across = new Float32Array(samples.length);
  const result = new Float32Array(samples.length);
  const { fround } = Math;
  for (let y = 0; y < height; y++) {
    const row = y * width;
    for (let x = 0; x < width; x++) {
      let sum = 0;
      for (let by = -REACH; by <= REACH; by++) {
        const from = x + by < 0 ? 0 : x + by >= width ? width - 1 : x + by;
        sum = fround(sum + fround((WEIGHTS[by + REACH] as number) * (samples[row + from] as number)));
      }
      across[row + x] = sum;
    }
  }
  // Row by row and not column by column, as the points of a row lie beside each other in memory.
  for (let y = 0; y < height; y++) {
    const row = y * width;
    for (let by = -REACH; by <= REACH; by++) {
      const from = (y + by < 0 ? 0 : y + by >= height ? height - 1 : y + by) * width;
      const weight = WEIGHTS[by + REACH] as number;
      for (let x = 0; x < width; x++)
        result[row + x] = fround((result[row + x] as number) + fround(weight * (across[from + x] as number)));
    }
  }
  return result;
}

/** CLAHE_TILES, CLAHE_CLIP. */
const TILES = 8;
const CLIP = 2;

/** Clahe: in each of 8 by 8 tiles the grays are spread by how often they are there, within limits; between the tiles it changes evenly. */
export function localContrast(plane: Uint8Array, width: number, height: number): Uint8Array {
  const tilesX = Math.min(TILES, width);
  const tilesY = Math.min(TILES, height);
  const maps = new Uint8Array(tilesX * tilesY * 256);
  for (let ty = 0; ty < tilesY; ty++) {
    const [top, bottom] = [Math.trunc((ty * height) / tilesY), Math.trunc(((ty + 1) * height) / tilesY)];
    for (let tx = 0; tx < tilesX; tx++) {
      const [left, right] = [Math.trunc((tx * width) / tilesX), Math.trunc(((tx + 1) * width) / tilesX)];
      const counts = new Int32Array(256);
      for (let y = top; y < bottom; y++)
        for (let at = y * width + left; at < y * width + right; at++) (counts[plane[at] as number] as number)++;
      const all = (right - left) * (bottom - top);
      const limit = Math.max(1, Math.trunc((CLIP * all) / 256));
      let excess = 0;
      for (let gray = 0; gray < 256; gray++) {
        excess += Math.max(0, (counts[gray] as number) - limit);
        counts[gray] = Math.min(counts[gray] as number, limit);
      }
      const each = Math.trunc(excess / 256);
      const rest = excess % 256;
      const map = (ty * tilesX + tx) * 256;
      let sum = 0;
      for (let gray = 0; gray < 256; gray++) {
        sum += (counts[gray] as number) + each + (gray < rest ? 1 : 0);
        maps[map + gray] = toByte((255 * sum) / all);
      }
    }
  }

  const across = between(width, tilesX);
  const down = between(height, tilesY);
  const result = new Uint8Array(plane.length);
  for (let y = 0; y < height; y++) {
    const upper = (down.first[y] as number) * tilesX;
    const lower = (down.second[y] as number) * tilesX;
    const low = down.weight[y] as number;
    for (let x = 0; x < width; x++) {
      const at = y * width + x;
      const gray = plane[at] as number;
      const right = across.weight[x] as number;
      const [one, other] = [across.first[x] as number, across.second[x] as number];
      const top =
        (maps[(upper + one) * 256 + gray] as number) * (1 - right) +
        (maps[(upper + other) * 256 + gray] as number) * right;
      const bottom =
        (maps[(lower + one) * 256 + gray] as number) * (1 - right) +
        (maps[(lower + other) * 256 + gray] as number) * right;
      result[at] = toByte(top * (1 - low) + bottom * low);
    }
  }
  return result;
}

/** For each row or column: the two tiles between whose middles it lies, and how near it is to the second. */
function between(length: number, tiles: number) {
  const place = (at: number) => ((at + 0.5) * tiles) / length - 0.5;
  const firstOf = (at: number) => Math.max(0, Math.floor(place(at)));
  return {
    first: Int32Array.from({ length }, (_, at) => firstOf(at)),
    second: Int32Array.from({ length }, (_, at) => Math.min(tiles - 1, firstOf(at) + 1)),
    weight: Float64Array.from({ length }, (_, at) => Math.max(0, Math.min(1, place(at) - firstOf(at)))),
  };
}

/** ClampByte. */
const toByte = (value: number): number => (value <= 0 ? 0 : value >= 255 ? 255 : roundHalfToEven(value));
