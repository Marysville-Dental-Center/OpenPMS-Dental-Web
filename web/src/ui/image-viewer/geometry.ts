// SPDX-License-Identifier: AGPL-3.0-or-later
// Where the picture lies in the view. All lengths are pixels of the screen, not of CSS, so that 100% is one pixel of the
// picture on one pixel of the screen, as in the Windows app (FormImageViewer.cs, FillZoom).

export type Turn = 0 | 90 | 180 | 270;
/** As the Windows app stores it: the picture is flipped left to right first and then turned clockwise. */
export type Orientation = { turn: Turn; flipped: boolean };
export type Size = { width: number; height: number };
export type Point = { x: number; y: number };
/** zoom 1 is the whole picture in the view. The pan moves its center away from the center of the view. */
export type Look = { zoom: number; panX: number; panY: number };
/** From picture to view: x' = a*x + c*y + e, y' = b*x + d*y + f. The corner of the first pixel is 0, 0. */
export type Matrix = { a: number; b: number; c: number; d: number; e: number; f: number; scale: number };

export const WHOLE: Look = { zoom: 1, panX: 0, panY: 0 };

/** OpenPmsDental/Forms/FormImageViewer.cs, ZOOM_STEP, ZOOM_MIN and ZOOM_MAX. */
export const ZOOM_STEP = 1.2;
const ZOOM_MIN = 0.25;
const ZOOM_MAX = 32;
/** So much of the picture stays in view, so that nobody loses it. */
const STAYS_IN_VIEW = 48;

export function turnedBy(orientation: Orientation, degrees: 90 | -90): Orientation {
  return { ...orientation, turn: ((orientation.turn + degrees + 360) % 360) as Turn };
}

/** ControlImageDisplay.cs, ToolBarFlip_Click: left and right change places on the screen, however the picture is turned. */
export function flippedOver({ turn, flipped }: Orientation): Orientation {
  return { turn: turn === 90 ? 270 : turn === 270 ? 90 : turn, flipped: !flipped };
}

function turnedSize(image: Size, turn: Turn): Size {
  return turn === 90 || turn === 270 ? { width: image.height, height: image.width } : image;
}

/** How large the picture is when all of it just fits (WpfControlsOD/Misc/ImageTools.cs, CalcScaleFit). */
export function fitScale(view: Size, image: Size, turn: Turn): number {
  const turned = turnedSize(image, turn);
  return Math.min(view.width / turned.width, view.height / turned.height);
}

export function scaleOf(view: Size, image: Size, turn: Turn, look: Look): number {
  const scale = fitScale(view, image, turn) * look.zoom;
  // "100%" comes back from a division and a multiplication; it must be exactly 1, as only then no pixel is mixed with another.
  return Math.abs(scale - 1) < 1e-6 ? 1 : scale;
}

export function placement(view: Size, image: Size, { turn, flipped }: Orientation, look: Look): Matrix {
  const scale = scaleOf(view, image, turn, look);
  const turned = turnedSize(image, turn);
  // The corner lies on a whole pixel, or at 100% every pixel would be spread over four.
  const left = Math.round(view.width / 2 + look.panX - (turned.width * scale) / 2);
  const top = Math.round(view.height / 2 + look.panY - (turned.height * scale) / 2);
  // About the center: flip x, then turn clockwise. y goes down, so 90 degrees take (x, y) to (-y, x).
  const cos = turn === 0 ? 1 : turn === 180 ? -1 : 0;
  const sin = turn === 90 ? 1 : turn === 270 ? -1 : 0;
  const mirror = flipped ? -1 : 1;
  const a = mirror * cos * scale;
  const b = mirror * sin * scale;
  const c = -sin * scale;
  const d = cos * scale;
  return {
    a: a + 0,
    b: b + 0,
    c: c + 0,
    d: d + 0,
    e: left + (turned.width * scale) / 2 - (a * image.width + c * image.height) / 2,
    f: top + (turned.height * scale) / 2 - (b * image.width + d * image.height) / 2,
    scale,
  };
}

export function toView({ a, b, c, d, e, f }: Matrix, { x, y }: Point): Point {
  return { x: a * x + c * y + e, y: b * x + d * y + f };
}

export function toPicture({ a, b, c, d, e, f }: Matrix, { x, y }: Point): Point {
  const area = a * d - b * c;
  return { x: (d * (x - e) - c * (y - f)) / area, y: (a * (y - f) - b * (x - e)) / area };
}

/** Zooms so that what lies under `at` stays there. */
export function zoomedAt(view: Size, image: Size, turn: Turn, look: Look, factor: number, at: Point): Look {
  const actualSize = 1 / fitScale(view, image, turn);
  // A very small or very large picture must still reach 100%.
  const zoom = Math.min(Math.max(ZOOM_MAX, actualSize), Math.max(Math.min(ZOOM_MIN, actualSize), look.zoom * factor));
  const real = zoom / look.zoom;
  const fromCenterX = at.x - view.width / 2;
  const fromCenterY = at.y - view.height / 2;
  return panned(view, image, turn, {
    zoom,
    panX: fromCenterX - (fromCenterX - look.panX) * real,
    panY: fromCenterY - (fromCenterY - look.panY) * real,
  });
}

/** One of two fingers moves from `before` to `at`, the other rests: what lies between them stays between them. */
export function pinched(view: Size, image: Size, turn: Turn, look: Look, before: Point, at: Point, other: Point): Look {
  const middle = (point: Point) => ({ x: (point.x + other.x) / 2, y: (point.y + other.y) / 2 });
  const apart = (point: Point) => Math.max(1, Math.hypot(point.x - other.x, point.y - other.y));
  const moved = {
    ...look,
    panX: look.panX + middle(at).x - middle(before).x,
    panY: look.panY + middle(at).y - middle(before).y,
  };
  return zoomedAt(view, image, turn, moved, apart(at) / apart(before), middle(at));
}

/** The look with its pan held so that part of the picture stays in view. */
export function panned(view: Size, image: Size, turn: Turn, look: Look): Look {
  const scale = scaleOf(view, image, turn, look);
  const turned = turnedSize(image, turn);
  const mostX = Math.max(0, (turned.width * scale + view.width) / 2 - STAYS_IN_VIEW);
  const mostY = Math.max(0, (turned.height * scale + view.height) / 2 - STAYS_IN_VIEW);
  return {
    zoom: look.zoom,
    panX: Math.min(mostX, Math.max(-mostX, look.panX)),
    panY: Math.min(mostY, Math.max(-mostY, look.panY)),
  };
}
