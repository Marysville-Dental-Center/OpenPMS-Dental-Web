// SPDX-License-Identifier: AGPL-3.0-or-later
// A drawn mouth that nobody has: lips, and two rows of teeth of different widths. As seen by a camera that is moved, turned or further away.
const size = (at, seed) => 0.07 + 0.018 * Math.sin(seed * 7.3 + at * 2.1);

/** Red, green and blue of each point, from 0 to 255. `x` and `y` in parts of the width, `deg` to the right. */
export function mouth(width, height, { x = 0, y = 0, zoom = 1, deg = 0, seed = 1 } = {}) {
  const turn = (deg * Math.PI) / 180;
  const [cos, sin] = [Math.cos(turn), Math.sin(turn)];
  const teeth = Array.from({ length: 9 }, (_, at) => size(at, seed));
  const all = teeth.reduce((sum, one) => sum + one, 0);
  const points = new Uint8Array(width * height * 3);
  const colorAt = (u, v) => {
    const open = (u / 0.36) ** 2 + (v / (0.16 + 0.01 * seed)) ** 2;
    const lips = (u / 0.43) ** 2 + (v / 0.25) ** 2;
    if (lips > 1) return [224 - 60 * Math.min(1, lips - 1), 178 - 50 * Math.min(1, lips - 1), 152];
    if (open > 1) return [176, 88 + 20 * Math.sin(u * 60), 88];
    let from = -all / 2;
    for (const [at, one] of teeth.entries()) {
      const off = (u - from - one / 2) / (one * 0.47);
      const upper = (v + 0.045 + 0.02 * u * u * 20) / (0.055 + 0.01 * Math.cos(at * seed));
      const lower = (v - 0.065 + 0.02 * u * u * 20) / (0.045 + 0.008 * Math.sin(at * seed));
      for (const down of [upper, lower])
        if (off ** 4 + down ** 4 < 1) {
          const light = 250 - 45 * off ** 2 - 25 * down ** 2;
          return [light, light * 0.95, light * 0.84];
        }
      from += one;
    }
    return Math.abs(v) < 0.11 ? [196, 104, 104] : [70, 24, 28];
  };
  for (let j = 0; j < height; j++)
    for (let i = 0; i < width; i++) {
      const X = i - width / 2 - x * width;
      const Y = j - height / 2 - y * width;
      points.set(colorAt((X * cos + Y * sin) / zoom / width, (Y * cos - X * sin) / zoom / width), 3 * (j * width + i));
    }
  return points;
}
