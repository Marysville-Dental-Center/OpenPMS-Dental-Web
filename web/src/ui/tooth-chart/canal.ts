// SPDX-License-Identifier: AGPL-3.0-or-later

import type { Point3 } from "./matrix";

/**
 * A root canal as a band that faces the eye: thin at the tip of the root, wider toward the crown, its bends made round. Six numbers for each
 * vertex, all in mm: the point, how far it is from the middle of the canal, half the width of the canal there, and of the band, which is
 * wider because of the glow.
 */
export const canalNumbers = 6;
const glowWidth = 4.2;
const radiusAtTip = 0.2;
const radiusAtCrown = 0.46;
const stepsPerPart = 8;

export function canalBand(points: readonly Point3[]): number[] {
  const line = rounded(points);
  const numbers: number[] = [];
  const lengths = [0];
  line.slice(1).forEach((point, index) => {
    const before = line[index] ?? point;
    lengths.push((lengths[index] ?? 0) + Math.hypot(point.x - before.x, point.y - before.y));
  });
  const whole = lengths.at(-1) || 1;
  const edges = line.map((point, index) => {
    const [before, after] = [line[index - 1] ?? point, line[index + 1] ?? point];
    const length = Math.hypot(after.x - before.x, after.y - before.y) || 1;
    const radius = radiusAtTip + (radiusAtCrown - radiusAtTip) * ((lengths[index] ?? 0) / whole) ** 0.7;
    const half = radius * glowWidth;
    const aside = { x: (-(after.y - before.y) / length) * half, y: ((after.x - before.x) / length) * half };
    return [-1, 1].map((side) => [
      point.x + side * aside.x,
      point.y + side * aside.y,
      point.z,
      side * half,
      radius,
      half,
    ]);
  });
  edges.slice(1).forEach((to, index) => {
    const from = edges[index];
    for (const corner of [from?.[0], from?.[1], to[1], from?.[0], to[1], to[0]]) numbers.push(...(corner ?? []));
  });
  return numbers;
}

/** Through all points without corners: at each it goes the way from the one before to the one after (Hermite's curve). */
function rounded(points: readonly Point3[]): Point3[] {
  const line: Point3[] = [];
  const at = (index: number) => points[Math.min(Math.max(index, 0), points.length - 1)] ?? { x: 0, y: 0, z: 0 };
  const apart = (a: Point3, b: Point3) => Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
  for (let i = 0; i < points.length - 1; i++) {
    const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    const length = apart(b, c);
    const [leaving, arriving] = [length / (apart(a, b) + length || 1), length / (length + apart(c, d) || 1)];
    for (let step = 0; step < stepsPerPart; step++) {
      const t = step / stepsPerPart;
      const [t2, t3] = [t * t, t * t * t];
      const of = (key: "x" | "y" | "z") =>
        (2 * t3 - 3 * t2 + 1) * b[key] +
        (t3 - 2 * t2 + t) * leaving * (c[key] - a[key]) +
        (3 * t2 - 2 * t3) * c[key] +
        (t3 - t2) * arriving * (d[key] - b[key]);
      line.push({ x: of("x"), y: of("y"), z: of("z") });
    }
  }
  const last = points.at(-1);
  return last ? [...line, last] : line;
}
