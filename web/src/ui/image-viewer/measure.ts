// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Point } from "./geometry";
import type { Spacing } from "./image";

/**
 * The scale of a picture as the Windows app stores it: pixels for one unit, decimals, unit, for example "20.5 1 mm"
 * (OpenPmsDentalBusiness/TableTypes/ImageDraw.cs, GetScale, GetDecimals, GetScaleUnits). Null when there is none.
 */
export function spacingOfScale(scaleValue: string): Spacing | null {
  const parts = scaleValue.split(" ");
  const pixelsPerUnit = Number(parts[0]);
  if (!(pixelsPerUnit > 0) || !Number.isFinite(pixelsPerUnit)) return null;
  const decimals = Number(parts[1]);
  return {
    x: 1 / pixelsPerUnit,
    y: 1 / pixelsPerUnit,
    unit: parts.length === 3 ? (parts[2] ?? "") : "",
    decimals: Number.isInteger(decimals) && decimals >= 0 && decimals <= 10 ? decimals : 0,
  };
}

/** From one point of the picture to another, in units of the spacing (OpenPmsDental/User Controls/ControlImageDisplay.cs, CalcLengthLine). */
export function lengthBetween(from: Point, to: Point, spacing?: Spacing): number {
  return Math.hypot((to.x - from.x) * (spacing?.x ?? 1), (to.y - from.y) * (spacing?.y ?? 1));
}

/** The length in words. Without a spacing nobody may take it for millimeters. */
export function lengthText(from: Point, to: Point, spacing?: Spacing): string {
  const length = lengthBetween(from, to, spacing);
  if (!spacing) return `${Math.round(length)} pixels`;
  return `${length.toFixed(spacing.decimals)} ${spacing.unit}`.trimEnd();
}
