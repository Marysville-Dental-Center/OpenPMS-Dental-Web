// SPDX-License-Identifier: AGPL-3.0-or-later
// The frame of a before and after on one of its two pictures, and what moving, zooming, turning and cropping make of it. Pure sums.
// A place in the frame is (u, v), from its middle, in parts of the frame's width; down is more. Everything of the picture is in parts of it.
import type { Frame } from "./server";

export interface Size {
  width: number;
  height: number;
}
export interface Place {
  u: number;
  v: number;
}
interface Point {
  x: number;
  y: number;
}

const radians = (degrees: number) => (degrees * Math.PI) / 180;

/** From -180 to 180. */
export const within = (degrees: number): number => ((((degrees + 180) % 360) + 360) % 360) - 180;

/** How far it is on the picture, in its pixels, for a step in the frame. */
function across({ Width, Degrees, IsFlipped }: Frame, { width }: Size, { u, v }: Place): Point {
  const [cos, sin] = [Math.cos(radians(Degrees)), Math.sin(radians(Degrees))];
  const [a, b] = [IsFlipped ? -u : u, v];
  return { x: Width * width * (a * cos - b * sin), y: Width * width * (a * sin + b * cos) };
}

/** Which pixel of the picture shows at a place in the frame. */
export function pixelAt(frame: Frame, picture: Size, place: Place): Point {
  const step = across(frame, picture, place);
  return { x: frame.X * picture.width + step.x, y: frame.Y * picture.height + step.y };
}

/** Where a pixel of the picture shows in the frame. */
export function placeOf(frame: Frame, picture: Size, { x, y }: Point): Place {
  const [cos, sin] = [Math.cos(radians(frame.Degrees)), Math.sin(radians(frame.Degrees))];
  const [dx, dy] = [x - frame.X * picture.width, y - frame.Y * picture.height];
  const scale = frame.Width * picture.width;
  const a = (dx * cos + dy * sin) / scale;
  return { u: frame.IsFlipped ? -a : a, v: (dy * cos - dx * sin) / scale };
}

/** For CSS: lays the whole picture, drawn `picture` large from the corner at the upper left, so that the frame is a box as wide as `width`. */
export function matrixOf(frame: Frame, picture: Size, aspect: number, width: number): string {
  const k = width / (frame.Width * picture.width);
  const [cos, sin] = [Math.cos(radians(frame.Degrees)) * k, Math.sin(radians(frame.Degrees)) * k];
  const flip = frame.IsFlipped ? -1 : 1;
  const [a, b, c, d] = [flip * cos, -sin, flip * sin, cos];
  const [x, y] = [frame.X * picture.width, frame.Y * picture.height];
  const e = width / 2 - a * x - c * y;
  const f = width / aspect / 2 - b * x - d * y;
  return `matrix(${[a, b, c, d, e, f].map((one) => Number(one.toFixed(6))).join(",")})`;
}

const withMiddle = (frame: Frame, picture: Size, { x, y }: Point): Frame => ({
  ...frame,
  X: x / picture.width,
  Y: y / picture.height,
});

/** The picture is pushed within the frame, which stays where it is. */
export const pushed = (frame: Frame, picture: Size, { u, v }: Place): Frame =>
  withMiddle(frame, picture, pixelAt(frame, picture, { u: -u, v: -v }));

/** As narrow and as wide as a frame may be on a picture. */
const narrowest = 0.02;
const widest = 10;

/** The picture gets larger by `factor`, and what shows at `at` stays there. */
export function zoomed(frame: Frame, picture: Size, factor: number, at: Place = { u: 0, v: 0 }): Frame {
  const Width = Math.min(widest, Math.max(narrowest, frame.Width / factor));
  const fixed = pixelAt(frame, picture, at);
  const step = across({ ...frame, Width }, picture, at);
  return withMiddle({ ...frame, Width }, picture, { x: fixed.x - step.x, y: fixed.y - step.y });
}

/** The picture turns clockwise about the middle of the frame, as one sees it. */
export const turned = (frame: Frame, degrees: number): Frame => ({
  ...frame,
  Degrees: within(frame.Degrees + (frame.IsFlipped ? degrees : -degrees)),
});

/** How far the picture seems turned, clockwise. */
export const turnOf = ({ Degrees, IsFlipped }: Frame): number => within(IsFlipped ? Degrees : -Degrees);

/** Left and right exchanged, as one sees it, about the middle of the frame. */
export const flipped = (frame: Frame): Frame => ({ ...frame, IsFlipped: !frame.IsFlipped });

/** A part of the frame, by its edges. */
export interface Cut {
  left: number;
  top: number;
  right: number;
  bottom: number;
}
export const whole = (aspect: number): Cut => ({
  left: -0.5,
  right: 0.5,
  top: -0.5 / aspect,
  bottom: 0.5 / aspect,
});
export const aspectOf = ({ left, top, right, bottom }: Cut): number => (right - left) / (bottom - top);

/** The frame becomes that part, which may also reach beyond it. Done alike for both pictures, they stay as they lie on each other. */
export function cropped(frame: Frame, picture: Size, { left, top, right, bottom }: Cut): Frame {
  const middle = pixelAt(frame, picture, { u: (left + right) / 2, v: (top + bottom) / 2 });
  return withMiddle({ ...frame, Width: frame.Width * (right - left) }, picture, middle);
}

export type Edge = "left" | "right" | "top" | "bottom";
/** As small as a frame gets by its handles, in parts of the one before. */
const smallest = 0.1;

/** One or two edges are moved, by a handle. With a fixed shape the others come along, and the opposite corner or the middle of the opposite edge stays. */
export function cutBy(cut: Cut, edges: readonly Edge[], { u, v }: Place, shape: number | null): Cut {
  const next = { ...cut };
  if (edges.includes("left")) next.left = Math.min(cut.left + u, cut.right - smallest);
  if (edges.includes("right")) next.right = Math.max(cut.right + u, cut.left + smallest);
  if (edges.includes("top")) next.top = Math.min(cut.top + v, cut.bottom - smallest);
  if (edges.includes("bottom")) next.bottom = Math.max(cut.bottom + v, cut.top + smallest);
  if (shape === null) return next;
  const isAcross = edges.includes("left") || edges.includes("right");
  const isDown = edges.includes("top") || edges.includes("bottom");
  const [width, height] = [next.right - next.left, next.bottom - next.top];
  // At a corner the larger of the two counts.
  const now = isAcross && (!isDown || width / shape >= height) ? width : height * shape;
  const long = now / shape;
  const [x, y] = [(cut.left + cut.right) / 2, (cut.top + cut.bottom) / 2];
  const [left, right] = edges.includes("left")
    ? [cut.right - now, cut.right]
    : edges.includes("right")
      ? [cut.left, cut.left + now]
      : [x - now / 2, x + now / 2];
  const [top, bottom] = edges.includes("top")
    ? [cut.bottom - long, cut.bottom]
    : edges.includes("bottom")
      ? [cut.top, cut.top + long]
      : [y - long / 2, y + long / 2];
  return { left, top, right, bottom };
}

/** The largest part of this shape, about the middle. */
export function shaped(aspect: number, shape: number): Cut {
  const width = Math.min(1, shape / aspect);
  const height = width / shape;
  return { left: -width / 2, right: width / 2, top: -height / 2, bottom: height / 2 };
}

/** The part of the frame that the picture doesn't fill, from 0 to 1. */
export function unfilled(frame: Frame, picture: Size, aspect: number): number {
  const { left, top, right, bottom } = whole(aspect);
  let corners = [
    { u: left, v: top },
    { u: right, v: top },
    { u: right, v: bottom },
    { u: left, v: bottom },
  ].map((place) => pixelAt(frame, picture, place));
  const all = areaOf(corners);
  // What lies beyond one edge of the picture after the other is cut away.
  const beyond: ((point: Point) => number)[] = [
    ({ x }) => x,
    ({ x }) => picture.width - x,
    ({ y }) => y,
    ({ y }) => picture.height - y,
  ];
  for (const inside of beyond) {
    corners = corners.flatMap((one, at) => {
      const other = corners[(at + 1) % corners.length] as Point;
      const [a, b] = [inside(one), inside(other)];
      const crossing = { x: one.x + ((other.x - one.x) * a) / (a - b), y: one.y + ((other.y - one.y) * a) / (a - b) };
      return [...(a >= 0 ? [one] : []), ...(a >= 0 !== b >= 0 ? [crossing] : [])];
    });
  }
  const part = 1 - areaOf(corners) / all;
  // Less than a hair at the edge is the rounding of the sums.
  return part < 0.0005 ? 0 : part;
}

const areaOf = (corners: readonly Point[]): number =>
  Math.abs(
    corners.reduce((sum, one, at) => {
      const other = corners[(at + 1) % corners.length] as Point;
      return sum + one.x * other.y - other.x * one.y;
    }, 0),
  ) / 2;
