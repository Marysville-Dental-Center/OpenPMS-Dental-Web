// SPDX-License-Identifier: AGPL-3.0-or-later
// Derived from the Windows program: SparksToothChart/ToothChartView.cs (see NOTICE).

import type { Point } from "./view";

/**
 * From where the chart is seen: only a way of looking, for the moment. It is no part of the content and is stored nowhere, and a picture or a
 * paper of the chart always shows the normal view.
 */
export type Angle = {
  /** In degrees. Above 0 the chewing sides of both jaws come to the front, below it the roots. */
  readonly tilt: number;
  /** In degrees, each tooth around its own length. Above 0 its front goes to the right. */
  readonly turn: number;
  /** The outer rows are seen from the tongue, mirrored: each tooth keeps its place, and mesial its side. */
  readonly isFromTongue: boolean;
};

export type Look = Angle & {
  /** 1 is the usual size. */
  readonly zoom: number;
  /** Where the part that is seen begins, as a share of the whole chart's width and height. */
  readonly part: Point;
};

export const normalLook: Look = { tilt: 0, turn: 0, isFromTongue: false, zoom: 1, part: { x: 0, y: 0 } };

const mostTilt = 75;
const leastTilt = -20;
const mostTurn = 70;
/** An angle smaller than this when the hand lets go was only unsteady, and is none. */
const snap = 4;
/** A way over the whole height tilts by this much, one over the whole width turns by this much, whatever the size. */
const degreesOfHeight = 120;
const degreesOfWidth = 160;
const mostZoom = 4;
/** One notch of the wheel, one press of a key. */
export const zoomStep = 1.25;
/** Nearer to the usual size than this is the usual size. */
const zoomSnap = 1.05;
/** One press of an arrow key, in degrees. */
export const angleStep = 10;

const within = (value: number, least: number, most: number) => Math.min(Math.max(value, least), most);

export const isAngleChanged = ({ tilt, turn, isFromTongue }: Angle) => tilt !== 0 || turn !== 0 || isFromTongue;
export const isChanged = (look: Look) => isAngleChanged(look) || look.zoom > 1;

export const withAngles = (look: Look, tilt: number, turn: number): Look => ({
  ...look,
  tilt: within(tilt, leastTilt, mostTilt),
  turn: within(turn, -mostTurn, mostTurn),
});

/**
 * The hand goes from one place to another, both as shares of the picture. The jaw on which it began follows it: an upper tooth that is
 * pushed up and a lower one that is pulled down show their chewing side, and the other jaw does the same, mirrored. `begun`: how the chart
 * was seen then, so that a hand that goes too far and comes back finds the angle where it was.
 */
export function dragged(begun: Look, from: Point, to: Point): Look {
  const isLower = begun.part.y + from.y / begun.zoom >= 0.5;
  const down = degreesOfHeight * (to.y - from.y);
  return withAngles(begun, begun.tilt + (isLower ? down : -down), begun.turn + degreesOfWidth * (to.x - from.x));
}

/** After the hand has let go. Each direction snaps by itself, so that a way straight up tilts and doesn't turn. */
export const rested = (look: Look): Look => ({
  ...look,
  tilt: Math.abs(look.tilt) < snap ? 0 : look.tilt,
  turn: Math.abs(look.turn) < snap ? 0 : look.turn,
});

function withPart(look: Look, zoom: number, part: Point): Look {
  const last = 1 - 1 / zoom;
  return { ...look, zoom, part: { x: within(part.x, 0, last), y: within(part.y, 0, last) } };
}

/** Larger or smaller by a factor. What is at this place of the picture stays there. */
export function zoomedAt(look: Look, at: Point, factor: number): Look {
  const wanted = within(look.zoom * factor, 1, mostZoom);
  const zoom = wanted < zoomSnap ? 1 : wanted;
  const shift = (from: number, share: number) => from + share / look.zoom - share / zoom;
  return withPart(look, zoom, { x: shift(look.part.x, at.x), y: shift(look.part.y, at.y) });
}

/** The larger chart goes with the hand, as far as its edge. */
export const movedBy = (look: Look, by: Point): Look =>
  withPart(look, look.zoom, { x: look.part.x - by.x / look.zoom, y: look.part.y - by.y / look.zoom });

/** So that this place of the whole chart is seen, and not at the very edge. Nothing moves when it is. */
export function showing(look: Look, place: Point): Look {
  const seen = 1 / look.zoom;
  const edge = 0.15 * seen;
  const near = (from: number, share: number) => within(from, share - seen + edge, share - edge);
  return withPart(look, look.zoom, { x: near(look.part.x, place.x), y: near(look.part.y, place.y) });
}

/** What a line at the foot of the chart says. Empty in the normal view. */
export function lookWords(look: Look, hasDrawings: boolean): string {
  if (!isChanged(look)) return "";
  const from = look.isFromTongue
    ? "Seen from the tongue side"
    : isAngleChanged(look)
      ? "Seen from another angle"
      : "Zoomed in";
  return isAngleChanged(look) && hasDrawings ? `${from}. Drawings and text are hidden` : from;
}
