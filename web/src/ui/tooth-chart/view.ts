// SPDX-License-Identifier: AGPL-3.0-or-later AND GPL-2.0-or-later
// Derived from Open Dental and the Windows program: SizeControl and the methods that turn pixels into mm in
// SparksToothChart/ToothChartData.cs, ProjectDirectX in Wpf3D/ToothScene.cs (see NOTICE).

import type { Matrix } from "./matrix";

export type Point = { readonly x: number; readonly y: number };

/** How much of the mouth the chart shows at least, in mm: 130 wide, 97.34 high. */
export const shownWidth = 130;
export const shownHeight = 97.34;

/** The size the chart had when drawing on it was added. Drawings are stored in this space for good. */
const drawingWidth = 410;
const drawingHeight = 307;

/** How mm in the mouth become pixels. The chart is seen straight on, so how near something is doesn't matter here. */
export type View = {
  /** In pixels of the screen, not of CSS. */
  readonly width: number;
  readonly height: number;
  /** Pixels for each mm. */
  readonly scale: number;
  /** How much larger the chart is than the 410 pixels it once had. Letters and drawings go by this. */
  readonly ratio: number;
  /** The whole chart, of which the picture shows a part when it is made larger. Otherwise both are the same. */
  readonly whole: { readonly x: number; readonly y: number; readonly width: number; readonly height: number };
  /** Where the chart proper begins, when there is more room at its sides or above it. */
  readonly left: number;
  readonly top: number;
  /** How many pixels of the screen one of CSS is. */
  readonly density: number;
};

/** ToothChartData.SizeControl, with its rounding to whole pixels. */
export function viewOf(
  width: number,
  height: number,
  density = 1,
  { zoom, part }: { readonly zoom: number; readonly part: Point } = { zoom: 1, part: { x: 0, y: 0 } },
): View {
  const isWide = shownWidth / width < shownHeight / height;
  const targetWidth = isWide ? Math.trunc((drawingWidth / drawingHeight) * height) : width;
  const targetHeight = isWide ? height : Math.trunc((drawingHeight / drawingWidth) * width);
  const whole = {
    x: -part.x * zoom * width || 0,
    y: -part.y * zoom * height || 0,
    width: zoom * width,
    height: zoom * height,
  };
  return {
    width,
    height,
    scale: zoom * (isWide ? height / shownHeight : width / shownWidth),
    ratio: (zoom * targetWidth) / drawingWidth,
    whole,
    left: whole.x + (isWide ? zoom * Math.trunc((width - targetWidth) / 2) : 0),
    top: whole.y + (isWide ? 0 : zoom * Math.trunc((height - targetHeight) / 2)),
    density,
  };
}

/** ProjectDirectX: whole numbers are the middles of pixels. Text is placed by this. */
export function toTextPixels(view: View, matrix: Matrix, x: number, y: number, z: number): Point {
  const mmX = x * matrix.xx + y * matrix.yx + z * matrix.zx + matrix.tx;
  const mmY = x * matrix.xy + y * matrix.yy + z * matrix.zy + matrix.ty;
  const middle = middleOf(view);
  return { x: middle.x + mmX * view.scale, y: middle.y - mmY * view.scale };
}

/** The middle of the mouth, in pixels of the picture. */
export function middleOf({ whole }: View): Point {
  return { x: whole.x + whole.width / 2, y: whole.y + whole.height / 2 };
}

/** ProjectToImage: half a pixel further, as a canvas counts from the edges of pixels. The teeth are drawn with the same half pixel. */
export function toPixels(view: View, matrix: Matrix, x: number, y: number, z: number): Point {
  const point = toTextPixels(view, matrix, x, y, z);
  return { x: point.x + 0.5, y: point.y + 0.5 };
}

/** The way back from toPixels: what was drawn at this pixel. */
export function fromPixels(view: View, pixel: Point): Point {
  const middle = middleOf(view);
  return { x: (pixel.x - 0.5 - middle.x) / view.scale, y: (middle.y + 0.5 - pixel.y) / view.scale };
}

/** PointPixToMm: which column somebody clicked in, by the rounded edges of the chart. It may lie outside the part that is always shown. */
export function toMm(view: View, pixel: Point): Point {
  return {
    x: (pixel.x - view.left) / view.scale - shownWidth / 2,
    y: shownHeight / 2 - (pixel.y - view.top) / view.scale,
  };
}

/** GetPointMouseScaled: into the space of stored drawings, to a tenth, and never outside of it. */
export function toDrawing(view: View, pixel: Point): Point {
  const within = (value: number, most: number) => Math.min(Math.max(Math.round(value * 10) / 10, 0), most);
  return {
    x: within((pixel.x - view.left) / view.ratio, drawingWidth),
    y: within((pixel.y - view.top) / view.ratio, drawingHeight),
  };
}

/** PointDrawingPixToMm: from the space of stored drawings. */
export function drawingToMm(view: View, point: Point): Point {
  const scale = view.ratio / view.scale;
  return { x: point.x * scale - shownWidth / 2, y: shownHeight / 2 - point.y * scale };
}
