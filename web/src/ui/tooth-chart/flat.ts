// SPDX-License-Identifier: AGPL-3.0-or-later AND GPL-2.0-or-later
// Derived from Open Dental and the Windows program: the 2D layer in SparksToothChart/Wpf3D/ToothSceneBuilder.cs and ToothScene.cs (see NOTICE).

import type { Rgb } from "./arrange";
import { type ChartFont, textWidth } from "./font";
import type { Matrix, Point3 } from "./matrix";
import { type Point, toPixels, toTextPixels, type View } from "./view";

/**
 * What lies flat over the teeth, in one color, without light and shadow: lines, fields, letters. In pixels from the top left. `what` says
 * in words what it is, for tests and messages, as in the Windows program.
 */
export type FlatItem =
  /** All polygons of one item run clockwise and are filled as one, so that overlapping ones leave no holes. */
  | {
      readonly kind: "shape";
      readonly what: string;
      readonly color: Rgb;
      readonly polygons: readonly (readonly Point[])[];
    }
  /** `x` and `y`: the top left of the line of text. */
  | {
      readonly kind: "text";
      readonly what: string;
      readonly color: Rgb;
      readonly text: string;
      readonly font: ChartFont;
      readonly x: number;
      readonly y: number;
      readonly width: number;
    };

/** AddText: a point in mm becomes the top left of the text, on whole pixels. */
export function textItem(
  view: View,
  matrix: Matrix,
  at: Point3,
  text: string,
  font: ChartFont,
  color: Rgb,
  what: string,
): FlatItem {
  const pixel = toTextPixels(view, matrix, at.x, at.y, at.z);
  const width = textWidth(font, text);
  return { kind: "text", what, color, text, font, x: Math.ceil(pixel.x), y: Math.floor(pixel.y), width };
}

/** AddLineList: each pair of points becomes a bar `width` mm wide. */
export function linesItem(
  view: View,
  matrix: Matrix,
  pairs: readonly (readonly [Point3, Point3])[],
  width: number,
  color: Rgb,
  what: string,
): FlatItem[] {
  const polygons: Point[][] = [];
  for (const [from, to] of pairs) {
    const length = Math.hypot(to.x - from.x, to.y - from.y);
    if (length === 0) continue; // straight toward the eye: nothing to see
    const aside = { x: (-(to.y - from.y) / length) * (width / 2), y: ((to.x - from.x) / length) * (width / 2) };
    polygons.push(
      [
        { x: from.x + aside.x, y: from.y + aside.y, z: from.z },
        { x: to.x + aside.x, y: to.y + aside.y, z: to.z },
        { x: to.x - aside.x, y: to.y - aside.y, z: to.z },
        { x: from.x - aside.x, y: from.y - aside.y, z: from.z },
      ].map((corner) => toPixels(view, matrix, corner.x, corner.y, corner.z)),
    );
  }
  return shapeItem(polygons, color, what);
}

/** AddExtendedLineStrip: a line through all points. At the joints each part is a little longer, so that no gap shows. */
export function stripItem(
  view: View,
  matrix: Matrix,
  points: readonly Point3[],
  width: number,
  color: Rgb,
  what: string,
  isLongerAtEnds: boolean,
): FlatItem[] {
  const pairs: (readonly [Point3, Point3])[] = [];
  points.slice(1).forEach((to, index) => {
    const from = points[index] ?? to;
    const length = Math.hypot(to.x - from.x, to.y - from.y, to.z - from.z);
    if (length === 0) return;
    const more = (isJoint: boolean) => (isJoint || isLongerAtEnds ? 0.08 / length : 0);
    pairs.push([along(from, to, -more(index > 0)), along(from, to, 1 + more(index < points.length - 2))]);
  });
  return linesItem(view, matrix, pairs, width, color, what);
}

/** The point on the line through both: 0 is the first, 1 the second. */
function along(from: Point3, to: Point3, part: number): Point3 {
  return {
    x: from.x + (to.x - from.x) * part,
    y: from.y + (to.y - from.y) * part,
    z: from.z + (to.z - from.z) * part,
  };
}

/** In mm; `bottom` is the lower edge. */
export type Field = {
  readonly left: number;
  readonly bottom: number;
  readonly width: number;
  readonly height: number;
};

/** AddRectangle. */
export function fieldItem(view: View, matrix: Matrix, field: Field, color: Rgb, what: string): FlatItem[] {
  const { left, bottom, width, height } = field;
  const corners = [
    { x: left, y: bottom + height },
    { x: left + width, y: bottom + height },
    { x: left + width, y: bottom },
    { x: left, y: bottom },
  ];
  return shapeItem([corners.map((corner) => toPixels(view, matrix, corner.x, corner.y, 0))], color, what);
}

/** CreatePolygons: upright rectangles snap to whole pixels, so that they are crisp. One that covers no pixel's middle is left out. */
export function shapeItem(polygons: readonly (readonly Point[])[], color: Rgb, what: string): FlatItem[] {
  const kept: (readonly Point[])[] = [];
  for (const polygon of polygons) {
    const snapped = isUpright(polygon) ? snap(polygon) : polygon;
    if (snapped.length < 3) continue;
    kept.push(signedArea(snapped) < 0 ? [...snapped].reverse() : snapped);
  }
  return kept.length > 0 ? [{ kind: "shape", what, color, polygons: kept }] : [];
}

/** IsAxisAlignedRectangle. */
function isUpright(polygon: readonly Point[]): boolean {
  return (
    polygon.length === 4 &&
    polygon.every((point, index) => {
      const next = polygon[(index + 1) % 4] ?? point;
      return Math.abs(point.x - next.x) <= 0.001 || Math.abs(point.y - next.y) <= 0.001;
    })
  );
}

/** SnapToDirectXPixels: a pixel belongs to the rectangle when its middle lies inside. */
function snap(polygon: readonly Point[]): Point[] {
  const across = polygon.map((point) => point.x);
  const down = polygon.map((point) => point.y);
  const left = Math.ceil(Math.min(...across) - 0.5);
  const right = Math.ceil(Math.max(...across) - 0.5);
  const top = Math.ceil(Math.min(...down) - 0.5);
  const bottom = Math.ceil(Math.max(...down) - 0.5);
  if (right <= left || bottom <= top) return [];
  return [
    { x: left, y: top },
    { x: right, y: top },
    { x: right, y: bottom },
    { x: left, y: bottom },
  ];
}

/** Above 0 when the polygon runs clockwise on the screen. */
function signedArea(polygon: readonly Point[]): number {
  return polygon.reduce((sum, point, index) => {
    const next = polygon[(index + 1) % polygon.length] ?? point;
    return sum + point.x * next.y - next.x * point.y;
  }, 0);
}
