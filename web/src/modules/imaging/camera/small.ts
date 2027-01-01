// SPDX-License-Identifier: AGPL-3.0-or-later
// A picture as the comparing wants it: 128 points wide, gray, and lying as it shows.
import { type Gray, wide } from "./near";

export interface Showing {
  turn: number;
  isFlipped: boolean;
}

let canvas: HTMLCanvasElement | null = null;

/** `shape`: width to height of the place it shows in. It lies in the middle and whole; beside it there is nothing. Null: it has no picture yet. */
export function smallOf(
  source: HTMLVideoElement | HTMLImageElement,
  shape: number,
  { turn, isFlipped }: Showing,
): Gray | null {
  const [width, height] =
    source instanceof HTMLVideoElement
      ? [source.videoWidth, source.videoHeight]
      : [source.naturalWidth, source.naturalHeight];
  if (width === 0 || height === 0) return null;
  const [w, h] = [wide, Math.max(8, Math.round(wide / shape))];
  canvas ??= document.createElement("canvas");
  Object.assign(canvas, { width: w, height: h });
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) return null;
  const [across, down] = turn % 180 === 0 ? [width, height] : [height, width];
  const zoom = Math.min(w / across, h / down);
  context.imageSmoothingQuality = "high";
  context.translate(w / 2, h / 2);
  context.rotate((turn * Math.PI) / 180);
  context.scale(isFlipped ? -zoom : zoom, zoom);
  context.drawImage(source, -width / 2, -height / 2);
  const { data } = context.getImageData(0, 0, w, h);
  const g = new Float32Array(w * h);
  for (let p = 0; p < g.length; p++) {
    const [red = 0, green = 0, blue = 0, there = 0] = data.subarray(p * 4, p * 4 + 4);
    g[p] = there < 255 ? -1 : (0.299 * red + 0.587 * green + 0.114 * blue) / 255;
  }
  return { g, w, h };
}
