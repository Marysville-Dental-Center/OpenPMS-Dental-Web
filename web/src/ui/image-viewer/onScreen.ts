// SPDX-License-Identifier: AGPL-3.0-or-later
// What the parts that show an image have in common: how large they are on the screen, and where the arrow keys point.
import type { Point, Size } from "./geometry";

/** Pixels of the screen, and how many of them make one CSS pixel. */
export type ScreenSize = Size & { ratio: number };

export const ARROWS: Record<string, Point> = {
  ArrowLeft: { x: -1, y: 0 },
  ArrowRight: { x: 1, y: 0 },
  ArrowUp: { x: 0, y: -1 },
  ArrowDown: { x: 0, y: 1 },
};

/** Tells the size of an element in pixels of the screen, now and after each change. */
export function watchSize(element: HTMLElement, onSize: (size: ScreenSize) => void): () => void {
  let last: ScreenSize = { width: 0, height: 0, ratio: 1 };
  const tell = (width: number, height: number) => {
    if (width === last.width && height === last.height) return;
    last = { width, height, ratio: element.clientWidth ? width / element.clientWidth : 1 };
    onSize(last);
  };
  const estimate = () =>
    tell(Math.round(element.clientWidth * devicePixelRatio), Math.round(element.clientHeight * devicePixelRatio));
  const observer = new ResizeObserver(([entry]) => {
    // The exact number, where the browser has it: one pixel off, and the whole picture would be resampled.
    const exact = entry?.devicePixelContentBoxSize?.[0];
    if (exact) tell(exact.inlineSize, exact.blockSize);
    else estimate();
  });
  try {
    observer.observe(element, { box: "device-pixel-content-box" });
  } catch {
    observer.observe(element);
    window.addEventListener("resize", estimate); // also comes when the browser's own zoom changes
  }
  return () => {
    observer.disconnect();
    window.removeEventListener("resize", estimate);
  };
}
