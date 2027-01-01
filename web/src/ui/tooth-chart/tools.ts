// SPDX-License-Identifier: AGPL-3.0-or-later
// Drawing on the chart: pen, eraser, another color, moving a text (ToothChartMouse in the Windows program). What is drawn or erased goes to the
// page, which stores it and gives it back with the content; until then the chart shows it by itself.
import type { Color, Drawing, DrawingPoint, Label } from "./content";

/** What a press on the chart does. Without one it selects teeth. */
export type ChartTool =
  | { readonly kind: "pen"; readonly color: Color; readonly onStroke: (points: readonly DrawingPoint[]) => void }
  | { readonly kind: "eraser"; readonly onErase: (drawing: number) => void }
  | { readonly kind: "color"; readonly onDrawing: (drawing: number) => void; readonly onLabel: (label: number) => void }
  | { readonly kind: "moveText"; readonly onMoved: (label: number, at: DrawingPoint) => void };

/** How near it has to be, in the space of the drawings. */
export const eraserRadius = 8;
/** A little more than the 2 of the Windows program, where one aims with the tip of a wand. */
export const colorRadius = 4;

/** From a point to the line between two others. */
function distance(point: DrawingPoint, from: DrawingPoint, to: DrawingPoint): number {
  const [x, y] = [to.x - from.x, to.y - from.y];
  const length = x * x + y * y;
  const part = length === 0 ? 0 : ((point.x - from.x) * x + (point.y - from.y) * y) / length;
  const at = Math.min(Math.max(part, 0), 1);
  return Math.hypot(point.x - from.x - at * x, point.y - from.y - at * y);
}

/** The first drawing within reach. Lines count, not only their ends: a quick hand leaves few points. */
export const drawingNear = (drawings: readonly Drawing[], point: DrawingPoint, radius: number): Drawing | undefined =>
  drawings.find(({ points }) => points.some((to, index) => distance(point, points[index - 1] ?? to, to) <= radius));

/** Whole numbers within the chart, as the Windows program stores the place of a text that was moved. */
export const textPlace = ({ x, y }: DrawingPoint): DrawingPoint => ({
  x: Math.round(Math.min(Math.max(x, 0), 410)),
  y: Math.round(Math.min(Math.max(y, 0), 307)),
});

/** What the chart shows before the page has stored it: the stroke so far, a text on its way. */
export interface Draft {
  stroke?: Drawing;
  label?: { id: number; at: DrawingPoint };
}

export const withDraft = <T extends { readonly drawings?: readonly Drawing[]; readonly labels?: readonly Label[] }>(
  content: T,
  { stroke, label }: Draft,
): T => ({
  ...content,
  ...(stroke && { drawings: [...(content.drawings ?? []), stroke] }),
  ...(label && { labels: (content.labels ?? []).map((one) => (one.id === label.id ? { ...one, at: label.at } : one)) }),
});
