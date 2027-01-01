// SPDX-License-Identifier: AGPL-3.0-or-later
// What helps to look at a picture at the pointer, on the screen only: a magnifying glass, and a spot in which the grays are spread. After
// ControlImageDisplay.cs (DrawViewingAids, panelMain_MouseWheel) and ImageAdjust.cs (StretchContrast).
import type { Matrix, Point, Size } from "./geometry";
import { toView } from "./geometry";
import { roundHalfToEven } from "./window";

export type Magnifier = 0 | 2 | 4;
/** Which of them are in use, and what the buttons and the wheel do. */
export type AidsInUse = {
  magnifier: Magnifier;
  hasSpot: boolean;
  /** Of the spot, in CSS pixels. */
  radius: number;
  onMagnifier: () => void;
  onSpot: () => void;
  onRadius: (radius: number) => void;
};
export const nextMagnifier = (now: Magnifier): Magnifier => (now === 0 ? 2 : now === 2 ? 4 : 0);

export const MAGNIFIER_RADIUS = 90;
export const SPOT_RADIUS = 80;
/** By a step of the wheel. */
export const spotRadius = (now: number, isLarger: boolean): number =>
  Math.max(30, Math.min(300, now + (isLarger ? 15 : -15)));

/** A square of the view, in pixels of the screen. */
export type Box = Point & { side: number };
/** Lays the picture into the square, enlarged about its middle. What isn't picture stays clear. */
export type Paint = (pen: CanvasRenderingContext2D, box: Box, zoom: number) => void;

const middleOf = ({ x, y, side }: Box): Point => ({ x: x + side / 2, y: y + side / 2 });

export function enlarged(matrix: Matrix, box: Box, zoom: number): Matrix {
  const at = middleOf(box);
  const { a, b, c, d, e, f, scale } = matrix;
  return {
    ...{ a: a * zoom, b: b * zoom, c: c * zoom, d: d * zoom },
    e: at.x + (e - at.x) * zoom,
    f: at.y + (f - at.y) * zoom,
    scale: scale * zoom,
  };
}
export function enlargedClip(clip: (Point & Size) | null, box: Box, zoom: number): (Point & Size) | null {
  if (!clip) return null;
  const at = middleOf(box);
  return {
    x: Math.round(at.x + (clip.x - at.x) * zoom),
    y: Math.round(at.y + (clip.y - at.y) * zoom),
    width: Math.round(clip.width * zoom),
    height: Math.round(clip.height * zoom),
  };
}

/** From now on the pen draws only where the picture is. */
export function within(
  pen: CanvasRenderingContext2D,
  box: Box,
  matrix: Matrix,
  size: Size,
  clip: (Point & Size) | null,
) {
  const corners = [
    { x: 0, y: 0 },
    { x: size.width, y: 0 },
    { x: size.width, y: size.height },
    { x: 0, y: size.height },
  ].map((corner) => toView(matrix, corner));
  pen.beginPath();
  for (const { x, y } of corners) pen.lineTo(x - box.x, y - box.y);
  pen.closePath();
  pen.clip();
  if (!clip) return;
  pen.beginPath();
  pen.rect(clip.x - box.x, clip.y - box.y, clip.width, clip.height);
  pen.clip();
}

/** Each picture in SVG below an element, where it stands on the page and cut off where its SVG ends. */
export const paintOf =
  (host: Element, ratio: number, clip: (Point & Size) | null = null): Paint =>
  (pen, box, zoom) => {
    const origin = host.getBoundingClientRect();
    const at = middleOf(box);
    for (const image of host.querySelectorAll("image")) {
      const lies = image.getScreenCTM();
      const around = image.ownerSVGElement?.getBoundingClientRect();
      if (!lies || !around) continue;
      pen.save();
      // From the page to the square.
      pen.setTransform(zoom, 0, 0, zoom, at.x * (1 - zoom) - box.x, at.y * (1 - zoom) - box.y);
      pen.scale(ratio, ratio);
      pen.translate(-origin.left, -origin.top);
      pen.beginPath();
      pen.rect(around.left, around.top, around.width, around.height);
      pen.clip();
      if (clip) {
        pen.beginPath();
        pen.rect(origin.left + clip.x / ratio, origin.top + clip.y / ratio, clip.width / ratio, clip.height / ratio);
        pen.clip();
      }
      pen.transform(lies.a, lies.b, lies.c, lies.d, lies.e, lies.f);
      try {
        pen.drawImage(image, 0, 0, image.width.baseVal.value, image.height.baseVal.value);
      } catch {
        // Its file isn't read yet.
      }
      pen.restore();
    }
  };

/**
 * The darkest and the lightest percent reach black and white, and what lies between is spread evenly, each color alike. Only what is picture
 * counts; the Windows app counts the ground beside it too.
 */
export function stretch(rgba: Uint8ClampedArray): void {
  const counts = new Uint32Array(256);
  let count = 0;
  for (let at = 0; at < rgba.length; at += 4) {
    if (rgba[at + 3] !== 255) continue;
    const [red = 0, green = 0, blue = 0] = [rgba[at], rgba[at + 1], rgba[at + 2]];
    const gray = roundHalfToEven(0.114 * blue + 0.587 * green + 0.299 * red);
    counts[gray] = (counts[gray] ?? 0) + 1;
    count++;
  }
  const most = Math.trunc(count / 100);
  const end = (from: number, step: 1 | -1) => {
    for (let gray = from, sum = 0; gray >= 0 && gray < 256; gray += step) {
      sum += counts[gray] ?? 0;
      if (sum > most) return gray;
    }
    return from;
  };
  const [low, high] = [end(0, 1), end(255, -1)];
  // All of one gray: there is nothing to spread.
  if (high - low < 2) return;
  const spread = Uint8ClampedArray.from({ length: 256 }, (_, gray) =>
    roundHalfToEven(Math.max(0, Math.min(255, (255 * (gray - low)) / (high - low)))),
  );
  for (let at = 0; at < rgba.length; at += 4)
    for (let color = at; color < at + 3; color++) rgba[color] = spread[rgba[color] ?? 0] ?? 0;
}
