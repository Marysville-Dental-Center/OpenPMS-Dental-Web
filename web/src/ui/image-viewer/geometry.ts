// SPDX-License-Identifier: AGPL-3.0-or-later
// Where the picture lies in the view. All lengths are pixels of the screen, not of CSS, so that 100% is one pixel of the
// picture on one pixel of the screen, as in the Windows app (FormImageViewer.cs, FillZoom).

/** Degrees clockwise, also parts of one. */
export type Turn = number;
/** The part of the turned picture that shows: its center, from the picture's center to the right and up, and its size, in pixels of the picture. */
export type Crop = { x: number; y: number; width: number; height: number };
/** As the Windows app stores it: the picture is flipped left to right first, then turned clockwise, then cropped. */
export type Orientation = { turn: Turn; flipped: boolean; crop?: Crop | null };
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

export function cosAndSin(degrees: number): [number, number] {
  const quarters = degrees / 90;
  // Exact for the quarter turns, which nearly all are.
  if (Number.isInteger(quarters)) {
    const quarter = ((quarters % 4) + 4) % 4;
    return [[1, 0, -1, 0][quarter] ?? 1, [0, 1, 0, -1][quarter] ?? 0];
  }
  const angle = (degrees * Math.PI) / 180;
  return [Math.cos(angle), Math.sin(angle)];
}

/** The room that a picture needs after its turn. */
export function turnedSize(image: Size, degrees: number): Size {
  const [cos, sin] = cosAndSin(degrees);
  return {
    width: Math.abs(image.width * cos) + Math.abs(image.height * sin),
    height: Math.abs(image.width * sin) + Math.abs(image.height * cos),
  };
}

/** How large it is once it is turned and cropped. */
export const shownSize = (image: Size, { turn, crop }: Orientation): Size => crop ?? turnedSize(image, turn);

/** How large the picture is when all that shows of it just fits (WpfControlsOD/Misc/ImageTools.cs, CalcScaleFit). */
export function fitScale(view: Size, image: Size, lie: Orientation): number {
  const shown = shownSize(image, lie);
  return Math.min(view.width / shown.width, view.height / shown.height);
}

export function scaleOf(view: Size, image: Size, lie: Orientation, look: Look): number {
  const scale = fitScale(view, image, lie) * look.zoom;
  // "100%" comes back from a division and a multiplication; it must be exactly 1, as only then no pixel is mixed with another.
  return Math.abs(scale - 1) < 1e-6 ? 1 : scale;
}

export function placement(view: Size, image: Size, lie: Orientation, look: Look): Matrix {
  const scale = scaleOf(view, image, lie, look);
  const turned = turnedSize(image, lie.turn);
  // The corner lies on a whole pixel, or at 100% every pixel would be spread over four.
  const left = Math.round(view.width / 2 + look.panX - ((lie.crop?.x ?? 0) + turned.width / 2) * scale);
  const top = Math.round(view.height / 2 + look.panY + ((lie.crop?.y ?? 0) - turned.height / 2) * scale);
  // About the center: flip x, then turn clockwise. y goes down, so 90 degrees take (x, y) to (-y, x).
  const [cos, sin] = cosAndSin(lie.turn);
  const mirror = lie.flipped ? -1 : 1;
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

/** What the crop leaves of the view, in whole pixels. Null: nothing is cropped. */
export function clipOf(matrix: Matrix, image: Size, { crop }: Orientation): (Point & Size) | null {
  if (!crop) return null;
  const center = toView(matrix, { x: image.width / 2, y: image.height / 2 });
  const x = Math.round(center.x + (crop.x - crop.width / 2) * matrix.scale);
  const y = Math.round(center.y - (crop.y + crop.height / 2) * matrix.scale);
  return {
    x,
    y,
    width: Math.max(1, Math.round(crop.width * matrix.scale)),
    height: Math.max(1, Math.round(crop.height * matrix.scale)),
  };
}

/** Of a point of the picture: how far it lies from the center to the right and down, once the picture is turned. */
export function fromCenter(image: Size, { turn, flipped }: Orientation, { x, y }: Point): Point {
  const [cos, sin] = cosAndSin(turn);
  const right = (x - image.width / 2) * (flipped ? -1 : 1);
  const down = y - image.height / 2;
  return { x: right * cos - down * sin, y: right * sin + down * cos };
}

/** The nearest point that shows, which may lie beside the picture where that is turned by another angle than a quarter. */
export function onShown(image: Size, lie: Orientation, point: Point): Point {
  const { width, height } = shownSize(image, lie);
  const middle = { x: lie.crop?.x ?? 0, y: -(lie.crop?.y ?? 0) };
  const at = fromCenter(image, lie, point);
  const x = between(middle.x - width / 2, at.x, middle.x + width / 2);
  const y = between(middle.y - height / 2, at.y, middle.y + height / 2);
  const [cos, sin] = cosAndSin(lie.turn);
  return {
    x: image.width / 2 + (x * cos + y * sin) * (lie.flipped ? -1 : 1),
    y: image.height / 2 + y * cos - x * sin,
  };
}

/** For the line below the picture. */
export function lieWords({ turn, flipped, crop }: Orientation): string[] {
  const clockwise = Math.round((((turn % 360) + 360) % 360) * 100) / 100;
  return [
    clockwise ? `turned ${clockwise}° clockwise` : "",
    flipped ? "flipped" : "",
    crop ? `cropped to ${crop.width} × ${crop.height}` : "",
  ].filter(Boolean);
}

export const between = (low: number, value: number, high: number): number => Math.min(high, Math.max(low, value));

export function toView({ a, b, c, d, e, f }: Matrix, { x, y }: Point): Point {
  return { x: a * x + c * y + e, y: b * x + d * y + f };
}

export function toPicture({ a, b, c, d, e, f }: Matrix, { x, y }: Point): Point {
  const area = a * d - b * c;
  return { x: (d * (x - e) - c * (y - f)) / area, y: (a * (y - f) - b * (x - e)) / area };
}

/** Zooms so that what lies under `at` stays there. */
export function zoomedAt(view: Size, image: Size, lie: Orientation, look: Look, factor: number, at: Point): Look {
  const actualSize = 1 / fitScale(view, image, lie);
  // A very small or very large picture must still reach 100%.
  const zoom = Math.min(Math.max(ZOOM_MAX, actualSize), Math.max(Math.min(ZOOM_MIN, actualSize), look.zoom * factor));
  const real = zoom / look.zoom;
  const fromCenterX = at.x - view.width / 2;
  const fromCenterY = at.y - view.height / 2;
  return panned(view, image, lie, {
    zoom,
    panX: fromCenterX - (fromCenterX - look.panX) * real,
    panY: fromCenterY - (fromCenterY - look.panY) * real,
  });
}

/** One of two fingers moves from `before` to `at`, the other rests: what lies between them stays between them. */
export function pinched(
  view: Size,
  image: Size,
  lie: Orientation,
  look: Look,
  before: Point,
  at: Point,
  other: Point,
): Look {
  const middle = (point: Point) => ({ x: (point.x + other.x) / 2, y: (point.y + other.y) / 2 });
  const apart = (point: Point) => Math.max(1, Math.hypot(point.x - other.x, point.y - other.y));
  const moved = {
    ...look,
    panX: look.panX + middle(at).x - middle(before).x,
    panY: look.panY + middle(at).y - middle(before).y,
  };
  return zoomedAt(view, image, lie, moved, apart(at) / apart(before), middle(at));
}

/** The look with its pan held so that part of the picture stays in view. */
export function panned(view: Size, image: Size, lie: Orientation, look: Look): Look {
  const scale = scaleOf(view, image, lie, look);
  const shown = shownSize(image, lie);
  const mostX = Math.max(0, (shown.width * scale + view.width) / 2 - STAYS_IN_VIEW);
  const mostY = Math.max(0, (shown.height * scale + view.height) / 2 - STAYS_IN_VIEW);
  return {
    zoom: look.zoom,
    panX: Math.min(mostX, Math.max(-mostX, look.panX)),
    panY: Math.min(mostY, Math.max(-mostY, look.panY)),
  };
}
