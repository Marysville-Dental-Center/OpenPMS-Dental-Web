// SPDX-License-Identifier: AGPL-3.0-or-later AND GPL-2.0-or-later
// Derived from Open Dental: ToothGraphic.GetRctLines in SparksToothChart/ToothGraphic.cs (see NOTICE).

import type { Point3 } from "./matrix";
import { shapeOf, type ToothId } from "./teeth";

/** The canals of a root canal treatment, from the tip of each root to the crown, for each model: x, y, z in mm, one point after the other. */
const canalsByShape = new Map<string, readonly (readonly number[])[]>();

function canals(shape: string, ...lines: readonly (readonly number[])[]) {
  canalsByShape.set(shape, lines);
}

canals(
  "1",
  [-0.7, 9.6, 1.6, 0.6, 8, 1.6, 1.2, 5.8, 1.6, 0.8, 0, 0.9],
  [-1.8, 9.5, 1.6, -1.6, 8, 1.6, -1.6, 5.8, 1.6, -0.9, 0, 0.9],
);
canals(
  "2",
  [0.3, 10.6, 3.4, 1.4, 8, 3.2, 1.7, 5, 1.9, 0.9, 0, 1],
  [-1.8, 10.5, 3.4, -2, 7, 3.2, -1.7, 4, 1.9, -1, 0, 1.1],
  [-2, 11.5, -3.7, -0.6, 6.3, -4, 0, 0, -2.3],
);
canals(
  "3",
  [1.4, 11.5, 3.4, 2.2, 9.4, 3.2, 2.4, 6.7, 3.2, 1.2, 0, 1.1],
  [-2.7, 11.5, 3.4, -2.9, 9, 3.2, -2.6, 5, 3.2, -1.2, 0, 1.1],
  [0, 12.5, -4.3, 0, 9.4, -4.3, 0, 0, -2.2],
);
canals("4", [0, 13.5, 1.2, -0.2, 10, 0.6, 0, 0, 0]);
canals("5", [-1.1, 13.5, 1.6, 0, 6, 1.6, 0, 0, 1]);
canals("6", [-0.4, 16.5, 0, 0, 11, 0, 0, 0, 0]);
canals("7", [-0.8, 12.5, 0.6, -0.3, 10, 0, 0, 0, 0]);
canals("8", [0, 12.6, 0, 0, 0, 0]);
canals("25", [-0.5, -12, 0, -0.2, -9, 0, 0, 0, 0]);
canals("27", [-0.5, -15.5, 0, -0.1, -13, 0, 0, 0, 0]);
canals("28", [-0.2, -13.5, 0, 0, 0, 0]);
canals("29", [-0.3, -14, 0, 0, -12, 0, 0, 0, 0]);
canals("30", [0.9, -13.5, 0, 2.2, -10, 0, 2.6, -7, 0, 1.7, 0, 0], [-4.3, -13.5, 0, -4, -9, 0, -3.3, -5, 0, -1.7, 0, 0]);
canals("31", [0, -12.5, 0, 1.8, -7.5, 0, 2.2, -4, 0, 1.7, 0, 0], [-3.4, -12.5, 0, -3.4, -8, 0, -3, -5, 0, -1.7, 0, 0]);
canals(
  "32",
  [-0.7, -10.5, 0, 0.8, -7.5, 0, 1.7, -4, 0, 1.6, 0, 0],
  [-3.2, -10.5, 0, -3.4, -8, 0, -3, -5, 0, -1.7, 0, 0],
);
canals(
  "A",
  [-3.7, 10.4, 3.4, -3.6, 7, 3.2, -3.4, 6, 3.2, -1.5, 0, 1.1],
  [3.1, 11.1, 3.4, 3.3, 9, 3.2, 3, 5, 3.2, 1.4, 0, 1.1],
);
canals(
  "B",
  [-3.7, 9, 3.4, -3.6, 7, 3.2, -3.4, 6, 3.2, -1.5, 0, 1.1],
  [3, 9.6, 3.4, 3.2, 8.8, 3.2, 2.9, 5, 3.2, 1.5, 0, 1.1],
);
canals("C", [0, 5.5, 0, 0, 3, 0, 0, 0, 0]);
canals("D", [0, 6.3, 0, 0, 3, 0, 0, 0, 0]);
canals("E", [0, 5, 0, 0, 3, 0, 0, 0, 0]);
canals("P", [0, -6.5, 0, 0, -3, 0, 0, 0, 0]);
canals("R", [0, -4.8, 0, 0, -4.5, 0, 0, 0, 0]);
canals(
  "S",
  [-3.7, -8.8, 3.4, -3.6, -7, 3.2, -3.4, -6, 3.2, -1.5, 0, 1.1],
  [3.2, -9.4, 3.4, 3.3, -7.5, 3.2, 3, -5, 3.2, 1.4, 0, 1.1],
);
canals(
  "T",
  [4.5, -10.8, 3.4, 4, -7, 3.2, 3.5, -6, 3.2, 1.5, 0, 1.1],
  [-5.1, -10.9, 3.4, -4.5, -9, 3.2, -3.5, -5, 3.2, -1.4, 0, 1.1],
);

export function rootCanalsOf(tooth: ToothId): Point3[][] {
  const { shape, isMirrored } = shapeOf(tooth);
  return (canalsByShape.get(shape) ?? []).map((numbers) => {
    const points: Point3[] = [];
    for (let i = 0; i + 2 < numbers.length; i += 3) {
      const x = numbers[i] ?? 0;
      points.push({ x: isMirrored ? -x : x, y: numbers[i + 1] ?? 0, z: numbers[i + 2] ?? 0 });
    }
    return points;
  });
}
