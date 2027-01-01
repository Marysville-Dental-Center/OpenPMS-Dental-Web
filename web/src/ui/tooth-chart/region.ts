// SPDX-License-Identifier: AGPL-3.0-or-later

/**
 * What of the picture a change is about. A filling on one tooth needs no other tooth to be drawn anew, only what reaches into its place. And what
 * looks alike and follows each other in the models is drawn at once.
 */
import type { Matrix } from "./matrix";
import { move } from "./matrix";
import { boxOf, type Group, type Models } from "./models";
import type { Scene, SolidItem, ToothPart } from "./scene";
import { teethInDrawingOrder } from "./teeth";

/** In mm, as the chart is measured. */
export type Region = { readonly left: number; readonly right: number; readonly bottom: number; readonly top: number };

/** The glow of a canal, and a point of the screen for the smooth edge. */
const margin = 1.6;
/** Of so many teeth at once the whole picture is drawn. */
const mostTeeth = 8;

const regions = new WeakMap<Matrix, Region>();

/** Where a part can be seen. All parts with one matrix are of one shape. */
export function regionOf({ matrix, shape }: SolidItem, models: Models): Region {
  const known = regions.get(matrix);
  if (known) return known;
  const model = models.shapes.get(shape);
  const corners = model ? boxOf(models, model).map((corner) => move(matrix, corner)) : [];
  const [across, up] = [corners.map(({ x }) => x), corners.map(({ y }) => y)];
  const found = {
    left: Math.min(...across),
    right: Math.max(...across),
    bottom: Math.min(...up),
    top: Math.max(...up),
  };
  regions.set(matrix, found);
  return found;
}

export function meets(a: Region, b: Region): boolean {
  return a.left <= b.right && b.left <= a.right && a.bottom <= b.top && b.bottom <= a.top;
}

/** What has to be drawn anew to get from one scene to the other. Null: everything. */
export function changedRegion(before: Scene, after: Scene, models: Models): Region | null {
  if (before.solidKey !== after.solidKey) return null;
  const changed = teethInDrawingOrder.filter((id) => before.parts.get(id) !== after.parts.get(id));
  if (changed.length === 0 || changed.length > mostTeeth) return null;
  const itemsOf = (part: ToothPart | undefined) => (part ? [...part.pale, ...part.solid, ...part.posts] : []);
  const all = changed
    .flatMap((id) => [...itemsOf(before.parts.get(id)), ...itemsOf(after.parts.get(id))])
    .map((item) => regionOf(item, models));
  if (all.length === 0) return null;
  return {
    left: Math.min(...all.map(({ left }) => left)) - margin,
    right: Math.max(...all.map(({ right }) => right)) + margin,
    bottom: Math.min(...all.map(({ bottom }) => bottom)) - margin,
    top: Math.max(...all.map(({ top }) => top)) + margin,
  };
}

/** Parts that are drawn at once: one matrix, one look, and their triangles follow each other. */
export type Batch = { readonly item: SolidItem; readonly start: number; readonly count: number };

/** `isCoarse`: with the fewer triangles. */
export function together(items: readonly SolidItem[], groups: ReadonlyMap<string, Group>, isCoarse = false): Batch[] {
  const batches: Batch[] = [];
  for (const item of items) {
    const group = groups.get(`${item.shape} ${item.group}`);
    if (!group) continue;
    const { start, count } = isCoarse ? group.coarse : group;
    const last = batches.at(-1);
    if (last && last.start + last.count === start && isAlike(last.item, item)) {
      batches[batches.length - 1] = { ...last, count: last.count + count };
    } else {
      batches.push({ item, start, count });
    }
  }
  return batches;
}

/** A border that is seen belongs to one part alone, and so does a sealant. */
function isAlike(a: SolidItem, b: SolidItem): boolean {
  const isPlain = (item: SolidItem) => !item.film && item.borders.every((border) => border === 0);
  return (
    a.matrix === b.matrix &&
    a.material === b.material &&
    a.opacity === b.opacity &&
    a.isGlass === b.isGlass &&
    (a.color === b.color || (a.color?.r === b.color?.r && a.color?.g === b.color?.g && a.color?.b === b.color?.b)) &&
    isPlain(a) &&
    isPlain(b)
  );
}
