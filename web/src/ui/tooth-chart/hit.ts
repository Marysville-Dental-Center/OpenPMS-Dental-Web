// SPDX-License-Identifier: AGPL-3.0-or-later

import { groupsOfSurface } from "./arrange";
import { type Surface, surfaces } from "./content";
import { type Matrix, move } from "./matrix";
import { cornerPoint, type Models } from "./models";
import type { Scene, SolidItem } from "./scene";
import type { ToothId } from "./teeth";
import { fromPixels, type Point } from "./view";

/** What lies under the mouse. `surface` is null on the root, on an implant, and on enamel that belongs to no filling. */
export type Hit = { readonly tooth: ToothId; readonly surface: Surface | null };

/**
 * The part of a tooth that is seen at a pixel, found by geometry: of all triangles that lie over the point, the one nearest to the eye. The
 * teeth that haven't erupted count only where no other tooth is, as they are drawn under the others.
 */
export function hitAt(scene: Scene, models: Models, pixel: Point): Hit | null {
  const { x, y } = fromPixels(scene.view, pixel);
  const item = nearestAt(scene.solid, models, x, y) ?? nearestAt(scene.pale, models, x, y);
  if (!item?.tooth) return null;
  const surface = surfaces.find((one) => groupsOfSurface[one].includes(item.group)) ?? null;
  return { tooth: item.tooth, surface };
}

function nearestAt(items: readonly SolidItem[], models: Models, x: number, y: number): SolidItem | null {
  let nearest: SolidItem | null = null;
  let nearestZ = Number.NEGATIVE_INFINITY;
  for (const item of items) {
    if (!isNear(item.matrix, models.extent, x, y)) continue;
    const z = frontAt(item, models, x, y);
    if (z !== null && z > nearestZ) {
      nearest = item;
      nearestZ = z;
    }
  }
  return nearest;
}

/** No point of a model is further from its middle than the corner of a box of `extent`. Most teeth are ruled out by this. */
function isNear(matrix: Matrix, extent: number, x: number, y: number): boolean {
  const reachX = extent * (Math.abs(matrix.xx) + Math.abs(matrix.yx) + Math.abs(matrix.zx));
  const reachY = extent * (Math.abs(matrix.xy) + Math.abs(matrix.yy) + Math.abs(matrix.zy));
  return Math.abs(x - matrix.tx) <= reachX && Math.abs(y - matrix.ty) <= reachY;
}

/** How near to the eye the part is at this point, or null if it isn't there. */
function frontAt(item: SolidItem, models: Models, x: number, y: number): number | null {
  const group = models.shapes.get(item.shape)?.groups.find((one) => one.name === item.group);
  if (!group) return null;
  let front: number | null = null;
  for (let i = group.start; i < group.start + group.count; i += 3) {
    const a = move(item.matrix, cornerPoint(models, i));
    const b = move(item.matrix, cornerPoint(models, i + 1));
    const c = move(item.matrix, cornerPoint(models, i + 2));
    const size = (b.x - a.x) * (c.y - a.y) - (c.x - a.x) * (b.y - a.y);
    if (size === 0) continue;
    // The shares of b and c in the point; that of a is the rest.
    const ofB = ((x - a.x) * (c.y - a.y) - (c.x - a.x) * (y - a.y)) / size;
    const ofC = ((b.x - a.x) * (y - a.y) - (x - a.x) * (b.y - a.y)) / size;
    if (ofB < 0 || ofC < 0 || ofB + ofC > 1) continue;
    const z = a.z + ofB * (b.z - a.z) + ofC * (c.z - a.z);
    if (front === null || z > front) front = z;
  }
  return front;
}
