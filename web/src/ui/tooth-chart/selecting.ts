// SPDX-License-Identifier: AGPL-3.0-or-later AND GPL-2.0-or-later
// Derived from Open Dental and the Windows program: GetToothAtPoint and GetAffectedTeeth in SparksToothChart/ToothChartData.cs, and
// SparksToothChart/ToothChartMouse.cs (see NOTICE).

import { type ArrangedTeeth, hasNumber } from "./arrange";
import {
  isRightSide,
  isUpper,
  type PermanentTooth,
  permanentTeeth,
  placeNumber,
  primaryOf,
  type ToothId,
  toothOfNumber,
  xOf,
} from "./teeth";
import type { Point } from "./view";

/** IsPermArea: near the middle line, where the numbers of the permanent teeth stand. Further out a primary tooth is meant. */
function isAtPermanentNumbers(y: number): boolean {
  return y <= 5.1 && y >= -4.4;
}

/** Which of the two teeth of a place is meant at this height; null when neither has a number, as a hidden tooth can't be selected. */
function toothOfPlace(teeth: ArrangedTeeth, place: PermanentTooth, y: number): ToothId | null {
  const primary = primaryOf(place);
  const hasPermanent = hasNumber(teeth, place);
  if (primary && hasNumber(teeth, primary) && !(hasPermanent && isAtPermanentNumbers(y))) return primary;
  return hasPermanent ? place : null;
}

/**
 * GetToothAtPoint, for a point in mm: the tooth whose column is nearest, above the middle line or below it, wherever in the column one
 * clicks. So a place without a tooth can be selected too. Of a shift to the front only whole mm count, as in the Windows program.
 */
export function toothAt(teeth: ArrangedTeeth, point: Point): ToothId {
  let nearest: ToothId = "1";
  let nearestDistance = Number.POSITIVE_INFINITY;
  for (const place of permanentTeeth) {
    if (isUpper(place) !== point.y > 0) continue;
    const tooth = toothOfPlace(teeth, place, point.y);
    if (!tooth) continue;
    const shift = Math.trunc(teeth.get(tooth)?.shiftM ?? 0);
    const distance = Math.abs(point.x - xOf(place) - (isRightSide(place) ? shift : -shift));
    if (distance < nearestDistance) {
      nearest = tooth;
      nearestDistance = distance;
    }
  }
  return nearest;
}

/**
 * GetAffectedTeeth: a quick movement of the mouse jumps over teeth; here are the last one and those between. In one case the Windows
 * program passes over a tooth that it would have taken from a slow mouse: a primary one over a hidden permanent one, near the middle line.
 * Here it is taken both times.
 */
export function teethPassed(teeth: ArrangedTeeth, from: ToothId, to: ToothId, y: number): ToothId[] {
  const passed: ToothId[] = [to];
  if (isUpper(from) !== isUpper(to)) return passed;
  const first = Math.min(placeNumber(from), placeNumber(to));
  const last = Math.max(placeNumber(from), placeNumber(to));
  for (let number = first + 1; number < last; number++) {
    const tooth = toothOfPlace(teeth, toothOfNumber(number), y);
    if (tooth) passed.push(tooth);
  }
  return passed;
}

export function toggled(selected: readonly ToothId[], teeth: readonly ToothId[]): ToothId[] {
  const result = new Set(selected);
  for (const tooth of teeth) {
    if (!result.delete(tooth)) result.add(tooth);
  }
  return [...result];
}

/** True when both have the same teeth, in whatever order (HasSelectedTeethChanged). */
export function isSameSelection(a: readonly ToothId[], b: readonly ToothId[]): boolean {
  return a.length === b.length && a.every((tooth) => b.includes(tooth));
}

/** The pointer pressed on the chart: pressing turns a tooth on or off, and so does each tooth that one moves over while it is pressed. */
export type Press = { readonly tooth: ToothId; readonly selected: readonly ToothId[]; readonly hasMoved: boolean };

/** `seen`: the tooth that is seen there, where the chart is looked at from another side. Then it counts, and not its column. */
export function press(
  teeth: ArrangedTeeth,
  selected: readonly ToothId[],
  point: Point,
  seen: ToothId | null = null,
): Press {
  const tooth = seen ?? toothAt(teeth, point);
  return { tooth, selected: toggled(selected, [tooth]), hasMoved: false };
}

export function movePress(teeth: ArrangedTeeth, before: Press, point: Point, seen: ToothId | null = null): Press {
  const tooth = seen ?? toothAt(teeth, point);
  if (tooth === before.tooth) return before;
  const passed = teethPassed(teeth, before.tooth, tooth, point.y);
  return { tooth, selected: toggled(before.selected, passed), hasMoved: true };
}

export type Direction = "left" | "right" | "up" | "down";

/** The next tooth for the arrow keys, which go as the chart looks: along the row, and from row to row in the same column. */
export function neighborOf(teeth: ArrangedTeeth, tooth: ToothId, direction: Direction): ToothId {
  const rows = numberRows(teeth);
  const row = rows.findIndex((one) => one.includes(tooth));
  if (row < 0) return rows.flat()[0] ?? tooth;
  const inRow = rows[row] ?? [];
  if (direction === "left" || direction === "right") {
    return inRow[inRow.indexOf(tooth) + (direction === "left" ? -1 : 1)] ?? tooth;
  }
  const next = rows[row + (direction === "up" ? -1 : 1)] ?? inRow;
  if (next === inRow) return tooth;
  return next.reduce((best, one) => (gap(one, tooth) < gap(best, tooth) ? one : best), next[0] ?? tooth);
}

function gap(a: ToothId, b: ToothId): number {
  return Math.abs(xOf(a) - xOf(b));
}

/** The numbers as they stand on the chart, from the top and from the left: primary, permanent, permanent, primary. Empty rows left out. */
export function numberRows(teeth: ArrangedTeeth): ToothId[][] {
  const upper = permanentTeeth.filter((tooth) => isUpper(tooth));
  const lower = permanentTeeth.filter((tooth) => !isUpper(tooth)).reverse();
  const primaries = (row: readonly PermanentTooth[]) => row.flatMap((tooth) => primaryOf(tooth) ?? []);
  return [primaries(upper), upper, lower, primaries(lower)]
    .map((row) => row.filter((tooth) => hasNumber(teeth, tooth)))
    .filter((row) => row.length > 0);
}
