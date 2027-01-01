// SPDX-License-Identifier: AGPL-3.0-or-later
// How far the live picture is from the earlier one, several times a second, on pictures of 128 points. It only says when to take the photo: what
// counts afterwards is the server's lining up. It knows whether two pictures lie on each other, and not whose mouth it is.
//
// What is compared is the direction of each edge and not how bright anything is, so that another light matters little.

/** Brightness from 0 to 1, row by row. Below 0: there is no picture here. */
export interface Gray {
  g: Float32Array;
  w: number;
  h: number;
}
/** At each point the direction of its edge, as long as it is clear. */
export interface Edges {
  x: Float32Array;
  y: Float32Array;
  w: number;
  h: number;
}
/** How the live picture has to be moved, turned and made larger to lie on the earlier one. `x` and `y` in parts of the width. */
export interface Place {
  x: number;
  y: number;
  zoom: number;
  deg: number;
}
/** `score`: 1 is the same picture, 0 is nothing in common. */
export type Found = Place & { score: number };

export const wide = 128;
export const here: Place = { x: 0, y: 0, zoom: 1, deg: 0 };

/** Once over it, so that the grain of a camera makes no edges. */
function softened({ g, w, h }: Gray): Float32Array {
  let now = g;
  for (const step of [1, w]) {
    const next = new Float32Array(now.length);
    for (let j = 0; j < h; j++) {
      for (let i = 0; i < w; i++) {
        const p = j * w + i;
        const own = now[p] ?? -1;
        const isFirst = step === 1 ? i === 0 : j === 0;
        const isLast = step === 1 ? i === w - 1 : j === h - 1;
        const before = isFirst ? own : (now[p - step] ?? -1);
        const after = isLast ? own : (now[p + step] ?? -1);
        next[p] = own < 0 || before < 0 || after < 0 ? own : (before + 2 * own + after) / 4;
      }
    }
    now = next;
  }
  return now;
}

export function edgesOf(picture: Gray): Edges {
  const { w, h } = picture;
  const g = softened(picture);
  const x = new Float32Array(w * h);
  const y = new Float32Array(w * h);
  let sum = 0;
  let count = 0;
  for (let j = 1; j < h - 1; j++) {
    for (let i = 1; i < w - 1; i++) {
      const p = j * w + i;
      const [left = -1, right = -1, above = -1, below = -1] = [g[p - 1], g[p + 1], g[p - w], g[p + w]];
      // Beside the picture.
      if (left < 0 || right < 0 || above < 0 || below < 0) continue;
      x[p] = right - left;
      y[p] = below - above;
      sum += Math.hypot(right - left, below - above);
      count++;
    }
  }
  // An edge counts the more the clearer it is, but the clearest don't outweigh all others.
  const usual = (sum / Math.max(1, count)) * 1.5 + 0.004;
  for (let p = 0; p < x.length; p++) {
    const [a = 0, b = 0] = [x[p], y[p]];
    const size = Math.hypot(a, b);
    if (size === 0) continue;
    const weight = size / Math.hypot(size, usual) / (size + usual);
    x[p] = a * weight;
    y[p] = b * weight;
  }
  return { x, y, w, h };
}

/** How well `live` lies on `earlier` when it is moved like this. */
export function scoreOf(earlier: Edges, live: Edges, place: Place): number {
  const { w, h } = earlier;
  const turn = (place.deg * Math.PI) / 180;
  const [cos, sin] = [Math.cos(turn), Math.sin(turn)];
  let [both, ofEarlier, ofLive, count] = [0, 0, 0, 0];
  // Every second point of every second row is enough, and four times as quick.
  for (let j = 1; j < h - 1; j += 2) {
    for (let i = 1; i < w - 1; i += 2) {
      const X = i - w / 2 - place.x * w;
      const Y = j - h / 2 - place.y * w;
      const u = (X * cos + Y * sin) / place.zoom + live.w / 2;
      const v = (Y * cos - X * sin) / place.zoom + live.h / 2;
      const k = Math.floor(u);
      const l = Math.floor(v);
      if (k < 1 || l < 1 || k >= live.w - 2 || l >= live.h - 2) continue;
      const [a, b] = [u - k, v - l];
      const p = l * live.w + k;
      const at = (from: Float32Array) =>
        (1 - b) * ((1 - a) * (from[p] ?? 0) + a * (from[p + 1] ?? 0)) +
        b * ((1 - a) * (from[p + live.w] ?? 0) + a * (from[p + live.w + 1] ?? 0));
      const [bx, by] = [at(live.x), at(live.y)];
      const rx = bx * cos - by * sin;
      const ry = bx * sin + by * cos;
      const q = j * w + i;
      const [ax = 0, ay = 0] = [earlier.x[q], earlier.y[q]];
      both += ax * rx + ay * ry;
      ofEarlier += ax * ax + ay * ay;
      ofLive += rx * rx + ry * ry;
      count++;
    }
  }
  if (count === 0) return 0;
  // Two that only touch at an edge may agree there by chance.
  const overlap = Math.min(1, count / ((w * h) / 4) / 0.6);
  return (both / Math.sqrt(ofEarlier * ofLive + 1e-9)) * overlap;
}

const steps = { x: 0.04, deg: 3, zoom: 0.06 };

/** From one place on always to the better one beside it. */
function climb(earlier: Edges, live: Edges, from: Place): Found {
  let best: Found = { ...from, score: scoreOf(earlier, live, from) };
  let size = 1;
  for (let round = 0; round < 30 && size > 1 / 12; round++) {
    const [move, turn, zoom] = [steps.x * size, steps.deg * size, steps.zoom * size];
    let isBetter = false;
    for (const change of [
      { x: move },
      { x: -move },
      { y: move },
      { y: -move },
      { deg: turn },
      { deg: -turn },
      { zoom },
      { zoom: -zoom },
    ] as Partial<Place>[]) {
      const next = {
        x: best.x + (change.x ?? 0),
        y: best.y + (change.y ?? 0),
        deg: best.deg + (change.deg ?? 0),
        zoom: best.zoom * (1 + (change.zoom ?? 0)),
      };
      const score = scoreOf(earlier, live, next);
      if (score > best.score) {
        best = { ...next, score };
        isBetter = true;
      }
    }
    if (!isBetter) size /= 2;
  }
  return best;
}

/** Places to begin from: a step beside a tooth the next one fits a little too, and from there one would never come back. */
const around: readonly Place[] = [-0.12, -0.06, 0, 0.06, 0.12].flatMap((x) =>
  [-0.08, -0.04, 0, 0.04, 0.08].map((y) => ({ ...here, x, y })),
);

/** Where the live picture lies now. `last`: where it was a moment ago, so that a slow hand is followed. */
export function nearest(earlier: Edges, live: Edges, last: Found | null): Found {
  const begun = around
    .map((place) => ({ place, score: scoreOf(earlier, live, place) }))
    .reduce((best, one) => (one.score > best.score ? one : best));
  const fromHere = climb(earlier, live, begun.place);
  if (!last || last.score < 0.35) return fromHere;
  const fromLast = climb(earlier, live, last);
  return fromLast.score > fromHere.score ? fromLast : fromHere;
}

/** How much two looks at the live picture differ: a hand that isn't still blurs the photo. */
export function movedBetween(before: Gray | null, now: Gray): number {
  if (!before || before.g.length !== now.g.length) return 1;
  let sum = 0;
  for (let p = 0; p < now.g.length; p++) sum += Math.abs((now.g[p] ?? 0) - (before.g[p] ?? 0));
  return sum / now.g.length;
}

/** So well it has to lie before the photo is taken by itself: strictly rather than generously, as there is a button too. */
const most = { aside: 0.02, deg: 2, zoom: 0.04 };
const alike = 0.45;
/** How far each is off, where 1 is the most that is allowed. */
const offs = ({ x, y, deg, zoom }: Place) => ({
  size: Math.abs(zoom - 1) / most.zoom,
  aside: Math.hypot(x, y) / most.aside,
  turn: Math.abs(deg) / most.deg,
});
const fits = (found: Found) => found.score > alike && Math.max(...Object.values(offs(found))) < 1;
const still = 0.03;

export type Hint = "bring" | "closer" | "away" | "move" | "turn" | "hold";

/** What the person should do: only what is furthest off, so that the words don't jump. */
export function hintOf(found: Found): Hint {
  if (fits(found)) return "hold";
  const { size, aside, turn } = offs(found);
  const furthest = Math.max(size, aside, turn);
  // It lies right and yet isn't alike: then it lies there by chance.
  if (found.score < 0.3 || furthest < 1) return "bring";
  if (furthest === size) return found.zoom > 1 ? "closer" : "away";
  return furthest === aside ? "move" : "turn";
}

/** So many good looks in a row. */
const enough = 3;

/** Counts the good looks. True once: now it is to be taken. */
export class Patience {
  #good = 0;
  /** Nothing is taken by itself before this, so that "Again" isn't answered by the same photo at once. */
  #from: number;

  constructor(from = 0) {
    this.#from = from;
  }

  look(found: Found, moved: number, at: number): boolean {
    this.#good = fits(found) && moved < still && at >= this.#from ? this.#good + 1 : 0;
    return this.#good === enough;
  }
}
