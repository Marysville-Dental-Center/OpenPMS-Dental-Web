// SPDX-License-Identifier: AGPL-3.0-or-later
// Parts of this file come from Open PMS - Dental: see each function.
//
// The Windows app's filters, translated line by line with its own loops and its own sorting, and none of the short cuts of filters.ts. The
// tests and proof.mjs compare the two.

const f = Math.fround;

/** Math.Round of .NET: a half goes to the even neighbor. */
export function mathRound(value) {
  const near = Math.round(value);
  return Math.abs(value % 1) === 0.5 && near % 2 !== 0 ? near - 1 : near;
}

/** ImageAdjust.cs, ClampByte. */
function clampByte(value) {
  if (value <= 0) return 0;
  if (value >= 255) return 255;
  return mathRound(value);
}

/** ImageAdjust.cs, Median and MedianUshort. */
function median(plane, width, height, radius) {
  const result = plane.slice();
  const size = 2 * radius + 1;
  const window = new Array(size * size);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let n = 0;
      for (let dy = -radius; dy <= radius; dy++) {
        const yy = Math.max(0, Math.min(height - 1, y + dy)) * width;
        for (let dx = -radius; dx <= radius; dx++) {
          const value = plane[yy + Math.max(0, Math.min(width - 1, x + dx))];
          let k = n - 1;
          while (k >= 0 && window[k] > value) {
            window[k + 1] = window[k];
            k--;
          }
          window[k + 1] = value;
          n++;
        }
      }
      result[y * width + x] = window[n >> 1];
    }
  }
  return result;
}

/** ImageAdjust.cs, GaussianBlur and GaussianBlurFloat. */
function gaussianBlur(plane, width, height, sigma) {
  const radius = Math.max(1, Math.ceil(3 * sigma));
  const kernel = [];
  let sum = 0;
  for (let i = -radius; i <= radius; i++) {
    const value = Math.exp(-(i * i) / (2 * sigma * sigma));
    kernel.push(f(value));
    sum += value;
  }
  for (let i = 0; i < kernel.length; i++) kernel[i] = f(kernel[i] / sum);
  const horizontal = new Float32Array(plane.length);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      let value = 0;
      for (let k = -radius; k <= radius; k++)
        value = f(value + f(kernel[k + radius] * plane[y * width + Math.max(0, Math.min(width - 1, x + k))]));
      horizontal[y * width + x] = value;
    }
  const result = new Float32Array(plane.length);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      let value = 0;
      for (let k = -radius; k <= radius; k++)
        value = f(value + f(kernel[k + radius] * horizontal[Math.max(0, Math.min(height - 1, y + k)) * width + x]));
      result[y * width + x] = value;
    }
  return result;
}

/** ImageAdjust.cs, Clahe, with 8 by 8 tiles and the limit 2. */
function clahe(plane, width, height) {
  const tilesX = Math.max(1, Math.min(8, width));
  const tilesY = Math.max(1, Math.min(8, height));
  const maps = [];
  for (let ty = 0; ty < tilesY; ty++) {
    const y0 = Math.trunc((ty * height) / tilesY);
    const y1 = Math.trunc(((ty + 1) * height) / tilesY);
    maps.push([]);
    for (let tx = 0; tx < tilesX; tx++) {
      const x0 = Math.trunc((tx * width) / tilesX);
      const x1 = Math.trunc(((tx + 1) * width) / tilesX);
      const histogram = new Array(256).fill(0);
      for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) histogram[plane[y * width + x]]++;
      const count = (x1 - x0) * (y1 - y0);
      const limit = Math.max(1, Math.trunc((2 * count) / 256));
      let excess = 0;
      for (let v = 0; v < 256; v++)
        if (histogram[v] > limit) {
          excess += histogram[v] - limit;
          histogram[v] = limit;
        }
      const add = Math.trunc(excess / 256);
      const remainder = excess % 256;
      for (let v = 0; v < 256; v++) histogram[v] += add + (v < remainder ? 1 : 0);
      let cumulative = 0;
      maps[ty].push(
        histogram.map((one) => {
          cumulative += one;
          return clampByte((255 * cumulative) / count);
        }),
      );
    }
  }
  const result = plane.slice();
  for (let y = 0; y < height; y++) {
    const fy = ((y + 0.5) * tilesY) / height - 0.5;
    const ty0 = Math.max(0, Math.floor(fy));
    const ty1 = Math.min(tilesY - 1, ty0 + 1);
    const wy = Math.max(0, Math.min(1, fy - ty0));
    for (let x = 0; x < width; x++) {
      const fx = ((x + 0.5) * tilesX) / width - 0.5;
      const tx0 = Math.max(0, Math.floor(fx));
      const tx1 = Math.min(tilesX - 1, tx0 + 1);
      const wx = Math.max(0, Math.min(1, fx - tx0));
      const v = plane[y * width + x];
      const top = maps[ty0][tx0][v] * (1 - wx) + maps[ty0][tx1][v] * wx;
      const bottom = maps[ty1][tx0][v] * (1 - wx) + maps[ty1][tx1][v] * wx;
      result[y * width + x] = clampByte(top * (1 - wy) + bottom * wy);
    }
  }
  return result;
}

/** ImageAdjust.cs, UnsharpMask, and the same lines in FilterBeforeWindow. */
function unsharpMask(plane, width, height, sharpen, maxValue) {
  const amount = (Math.min(100, sharpen) / 100) * 1.5;
  const blur = gaussianBlur(plane, width, height, 1.5);
  return plane.map((value, p) => Math.max(0, Math.min(maxValue, mathRound(value + amount * f(value - blur[p])))));
}

/**
 * ImageAdjust.cs, WindowDicom with FilterBeforeWindow, or for another picture ApplyColorSettings and then FilterPlane. `samples` are at the
 * depth at which the app's own reader keeps them, and `windowOf` gives the gray of one of them.
 */
export function asWindowsFilters(samples, { width, height, bits, isDicom }, filters, windowOf) {
  const { gamma, sharpen, smooth, isAutoContrast, isInverted } = filters;
  const radius = { Off: 0, Low: 1, High: 2 }[smooth];
  let data = samples;
  if (isDicom) {
    if (radius) data = median(data, width, height, radius);
    if (sharpen > 0) data = unsharpMask(data, width, height, sharpen, 2 ** bits - 1);
  }
  let plane = Uint8Array.from(data, windowOf);
  if (!isDicom && radius) plane = median(plane, width, height, radius);
  if (isAutoContrast) plane = clahe(plane, width, height);
  if (!isDicom && sharpen > 0) plane = unsharpMask(plane, width, height, sharpen, 255);
  const hasGamma = gamma > 0 && Math.abs(gamma - 1) >= 0.005;
  const table = Array.from({ length: 256 }, (_, v) => {
    const value = 255 * (v / 255) ** (1 / (hasGamma ? gamma : 1));
    return clampByte(isInverted ? 255 - value : value);
  });
  return plane.map((value) => table[value]);
}
