// SPDX-License-Identifier: AGPL-3.0-or-later
// What is drawn on an image or a mount: lines, pen, polygons, texts and the scale. How they are stored, how one of them is found under the
// pointer, and what each tool makes of it. All points are those of the image as it was taken, or of the mount. After the Windows app
// (ImageDraw.cs; ControlImageDisplay.cs, panelMain_MouseDown, EraseAt, ChangeColorAt, HitTestLine; FrmImageScale, FrmImageDrawEdit).
import type { Schemas } from "../../../api/types";
import { fromCenter, type Orientation, type Point } from "../../../ui/image-viewer/geometry";
import type { Size } from "../layout";

export type Drawing = Schemas["ImageDrawingShown"];
export type NewDrawing = Schemas["ImageDrawCreate"];

// ---- As it is stored -------------------------------------------------------------------------------------------------------------------

/** "45.2,68.1;48,70". None at all when a part of it isn't a point. */
export function pointsOf({ DrawingSegment = "" }: Pick<Drawing, "DrawingSegment">): Point[] {
  const points: Point[] = [];
  for (const part of DrawingSegment.split(";")) {
    const [x, y, ...more] = part.split(",");
    if (x === undefined || y === undefined || more.length > 0) return [];
    points.push({ x: Number.parseFloat(x) || 0, y: Number.parseFloat(y) || 0 });
  }
  return points;
}

/** So much text the field holds. */
const LONGEST = 65_535;

/** Nothing is stored that lies outside of the picture, and no point twice in a row. */
export function segmentOf(points: readonly Point[], { width, height }: Size): string {
  const tenth = (value: number, most: number) => String(Math.round(Math.min(Math.max(value, 0), most) * 10) / 10);
  const words = points
    .map(({ x, y }) => `${tenth(x, width)},${tenth(y, height)}`)
    .filter((word, at, all) => word !== all[at - 1]);
  // A very long line of the pen keeps its course with every second point.
  const text = words.join(";");
  return text.length <= LONGEST
    ? text
    : segmentOf(
        points.filter((_, at) => at % 2 === 0),
        { width, height },
      );
}

export interface Words extends Point {
  text: string;
}
/** "25,123;This shows". All behind the first semicolon is the text. */
export function wordsOf({ DrawText = "" }: Pick<Drawing, "DrawText">): Words {
  const at = DrawText.indexOf(";");
  if (at < 0) return { x: 0, y: 0, text: "" };
  const [, x = "0", y = "0"] = /^(-?\d+\.?\d*),(-?\d+\.?\d*)$/.exec(DrawText.slice(0, at)) ?? [];
  return { x: Math.trunc(Number(x)), y: Math.trunc(Number(y)), text: DrawText.slice(at + 1) };
}
/** One line only, as no other is stored. */
export const drawTextOf = ({ x, y, text }: Words): string =>
  `${Math.trunc(x)},${Math.trunc(y)};${text.replace(/\s*[\r\n]+\s*/g, " ")}`;

/** Of the whole field, its place included. */
export const LONGEST_TEXT = 255;
export function whyNoText(words: Words): string | null {
  if (words.text.trim() === "") return "Text is required.";
  return drawTextOf(words).length > LONGEST_TEXT ? "This text is too long." : null;
}

/** In points of the picture, as it is shown: smaller or larger ones are of no use to anybody. */
export const fontSizeOf = ({ FontSize = 0 }: Pick<Drawing, "FontSize">): number => Math.min(Math.max(FontSize, 1), 100);
/** Of a new text, so that it looks the same size at each zoom. `zoom` 1: one point of the picture on one of the screen. */
export const newFontSize = (zoom: number, apparent = 8): number => Math.round((apparent / zoom) * 100) / 100;

/** White that is clear: a text without a ground. */
export const CLEAR = 16_777_215;
export const isClear = (argb: number): boolean => argb >>> 24 === 0;
/** As the API has a color, from "#a9c6ff". */
export const toArgb = (color: string): number => 0xff00_0000 | Number.parseInt(color.slice(1), 16) | 0;

/** Of the first drawing on an image by itself: light enough for an X-ray, as `--picture-line`. On a mount it is the mount's. */
export const FIRST_COLOR = toArgb("#a9c6ff");
/** Behind a text of this color, so that it can be read on any image. */
export function groundFor(color: number): number {
  const light = ((color >> 16) & 255) * 0.3 + ((color >> 8) & 255) * 0.59 + (color & 255) * 0.11;
  return toArgb(light > 127 ? "#000000" : "#ffffff");
}

// ---- The scale, one for each image or mount ---------------------------------------------------------------------------------------------

export interface Scale {
  /** So many pixels are one unit. */
  pixels: number;
  decimals: number;
  unit: string;
}
/** The unit is one word, or the Windows app shows none. */
export const scaleText = ({ pixels, decimals, unit }: Scale): string =>
  [Number(pixels.toPrecision(7)), decimals, unit.replace(/\s+/g, "")].filter((one) => one !== "").join(" ");

export const scaleIn = (drawings: readonly Drawing[]): Drawing | undefined =>
  drawings.find((drawing) => drawing.DrawType === "ScaleValue");

/** From a line whose real length somebody knows. */
export function pixelsPerUnit(points: readonly Point[], known: number): number | { why: string } {
  const length = lengthOf(points);
  if (length === 0) return { why: "Please click on a line of known length first." };
  if (!(known > 0)) return { why: "Please enter a known length greater than zero first." };
  return Number((length / known).toPrecision(7));
}
export const NO_SCALE = "A scale must be set before using measure.";

/** All parts of a line together, in pixels. */
export const lengthOf = (points: readonly Point[]): number =>
  points.slice(1).reduce((sum, point, at) => sum + distance(point, points[at] ?? point), 0);
const distance = (one: Point, other: Point) => Math.hypot(one.x - other.x, one.y - other.y);

// ---- What is under the pointer ----------------------------------------------------------------------------------------------------------

/** So near one must come, in points of the screen. They are divided by the zoom, so that it feels the same at each. */
export const NEAR = { point: 3, color: 5, eraser: 6 } as const;
/** A finger covers more than a pointer. */
export const nearFor = (tool: keyof typeof NEAR, zoom: number, isFinger: boolean): number =>
  (NEAR[tool] * (isFinger ? 4 : 1)) / zoom;

function isOnLine(one: Point, other: Point, at: Point, near: number): boolean {
  const [x, y] = [other.x - one.x, other.y - one.y];
  const length = x * x + y * y;
  const along = length === 0 ? 0 : Math.min(1, Math.max(0, ((at.x - one.x) * x + (at.y - one.y) * y) / length));
  return distance(at, { x: one.x + along * x, y: one.y + along * y }) <= near;
}

/** The first point of the part of the line that is under the pointer, or -1. */
const partAt = (points: readonly Point[], at: Point, near: number): number =>
  points.slice(1).findIndex((point, index) => isOnLine(points[index] ?? point, point, at, near));

/** As a polygon is filled: inside where a ray crosses its edges an odd number of times. */
export function isInside(points: readonly Point[], at: Point): boolean {
  let isIn = false;
  for (const [index, one] of points.entries()) {
    const other = points.at(index - 1) ?? one;
    if (one.y > at.y !== other.y > at.y && at.x < ((other.x - one.x) * (at.y - one.y)) / (other.y - one.y) + one.x)
      isIn = !isIn;
  }
  return isIn;
}

/** How large a text is, and how the image lies on which its letters stand upright. */
export type TextBox = Size & { lie?: Pick<Orientation, "turn" | "flipped"> };
/** Only the page that draws it knows. */
export type Measure = (drawing: Drawing) => TextBox;
const NOTHING: Size = { width: 0, height: 0 };

export function isUnder(drawing: Drawing, at: Point, near: number, measure: Measure): boolean {
  if (drawing.DrawType === "ScaleValue") return false;
  if (drawing.DrawType === "Text") {
    const { x, y } = wordsOf(drawing);
    const { width, height, lie } = measure(drawing);
    // From the corner where it begins to the right and down, as one sees it. On a flipped image it ends there.
    const from = { x: at.x - x, y: at.y - y };
    const { x: right, y: down } = lie ? fromCenter(NOTHING, lie, from) : from;
    const left = lie?.flipped ? -width : 0;
    return right >= left - near && right <= left + width + near && down >= -near && down <= height + near;
  }
  const points = pointsOf(drawing);
  return partAt(points, at, near) >= 0 || (drawing.DrawType === "Polygon" && isInside(points, at));
}

// ---- The tools --------------------------------------------------------------------------------------------------------------------------

/** What a tool is to do: make one, change one, or take one away. */
export type Draft = { add: NewDrawing } | { change: Drawing; to: Partial<Drawing> } | { erase: Drawing };

/** On what is drawn, and with which color. */
export interface Sheet {
  on: { DocNum: number } | { MountNum: number };
  size: Size;
  color: number;
  ground: number;
}

/** A line, the pen or a polygon, once the button is let go. Null: a click without a way isn't one. */
export function drawn(type: "Line" | "Pen" | "Polygon", points: readonly Point[], sheet: Sheet): Draft | null {
  const segment = segmentOf(points, sheet.size);
  if (!segment.includes(";")) return null;
  return { add: { ...sheet.on, DrawType: type, ColorDraw: sheet.color, DrawingSegment: segment } };
}

/** Whoever begins at the last point of a line goes on with it. From no other point. */
export const lineToExtend = (drawings: readonly Drawing[], at: Point, near: number): Drawing | undefined =>
  drawings.find((one) => {
    const last = one.DrawType === "Line" && !one.Finding ? pointsOf(one).at(-1) : undefined;
    return last !== undefined && distance(last, at) <= near;
  });
export function extended(line: Drawing, points: readonly Point[], size: Size): Draft | null {
  const segment = segmentOf([...pointsOf(line), ...points], size);
  return segment === line.DrawingSegment ? null : { change: line, to: { DrawingSegment: segment } };
}

export const written = (words: Words, fontSize: number, { on, color, ground }: Sheet): Draft => ({
  add: {
    ...on,
    DrawType: "Text",
    ColorDraw: color,
    ColorBack: ground,
    FontSize: fontSize,
    DrawText: drawTextOf(words),
  },
});
/** A text is dragged to another place. */
export const movedTo = (text: Drawing, { x, y }: Point, { width, height }: Size): Draft => ({
  change: text,
  to: {
    DrawText: drawTextOf({
      x: Math.min(Math.max(x, 0), width),
      y: Math.min(Math.max(y, 0), height),
      text: wordsOf(text).text,
    }),
  },
});

export function scaled(scale: Scale, drawings: readonly Drawing[], { on }: Pick<Sheet, "on">): Draft {
  const before = scaleIn(drawings);
  const DrawingSegment = scaleText(scale);
  return before
    ? { change: before, to: { DrawingSegment } }
    : { add: { ...on, DrawType: "ScaleValue", DrawingSegment } };
}

/** "Edit Points". Where one takes hold of a line: at one of its points, or between two, where a new one comes. */
export type Grip = { line: Drawing; points: Point[]; at: number };
export function gripAt(drawings: readonly Drawing[], at: Point, near: number): Grip | null {
  for (const line of drawings) {
    if (line.DrawType !== "Line") continue;
    const points = pointsOf(line);
    const point = points.findIndex((one) => distance(one, at) <= near);
    if (point >= 0) return { line, points, at: point };
    const part = partAt(points, at, near);
    if (part >= 0) return { line, points: points.toSpliced(part + 1, 0, at), at: part + 1 };
  }
  return null;
}
export function pointMoved({ line, points, at }: Grip, to: Point, size: Size): Draft | null {
  const segment = segmentOf(points.with(at, to), size);
  // All points at the same place would be no line any more.
  return segment.includes(";") && segment !== line.DrawingSegment
    ? { change: line, to: { DrawingSegment: segment } }
    : null;
}

export const FINDING =
  "This was found by the image analysis. It can't be erased by itself, only all of them: Layers, Delete annotations.";

/** Shift and a click on a point. With the last but one the line goes. */
export function pointRemoved(
  drawings: readonly Drawing[],
  at: Point,
  near: number,
  size: Size,
): Draft | { why: string } | null {
  for (const line of drawings) {
    if (line.DrawType !== "Line") continue;
    const points = pointsOf(line);
    const point = points.findIndex((one) => distance(one, at) <= near);
    if (point < 0) continue;
    if (points.length > 2) return { change: line, to: { DrawingSegment: segmentOf(points.toSpliced(point, 1), size) } };
    return line.Finding ? { why: FINDING } : { erase: line };
  }
  return null;
}

/** The eraser passes by what the image analysis has found. */
export function erasedAt(drawings: readonly Drawing[], at: Point, near: number, measure: Measure): Draft | null {
  const hit = drawings.find((one) => !one.Finding && isUnder(one, at, near, measure));
  return hit ? { erase: hit } : null;
}

/** "Change Color". Of a text the ground too. */
export function coloredAt(
  drawings: readonly Drawing[],
  at: Point,
  near: number,
  measure: Measure,
  { color, ground }: Pick<Sheet, "color" | "ground">,
): Draft | null {
  const hit = drawings.find((one) => isUnder(one, at, near, measure));
  if (!hit) return null;
  const isText = hit.DrawType === "Text";
  if (hit.ColorDraw === color && (!isText || hit.ColorBack === ground)) return null;
  return { change: hit, to: { ColorDraw: color, ...(isText && { ColorBack: ground }) } };
}
