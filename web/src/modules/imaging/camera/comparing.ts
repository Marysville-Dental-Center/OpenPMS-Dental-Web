// SPDX-License-Identifier: AGPL-3.0-or-later
// Looks at the live picture again and again and says how it lies on the earlier one. It never begins a look before the last one is done.
import { ownWorker } from "../../../ui/image-viewer/useFiltered";
import { edgesOf, type Found, type Gray, movedBetween, nearest } from "./near";
import type { Job } from "./nearWorker";
import workerAddress from "./nearWorker?worker&url";

const newWorker = ownWorker(workerAddress);

/** Between two looks, in milliseconds. */
const pause = 160;

/** `look` gives the live picture as it is now. Gives back what ends it. */
export function compare(
  earlier: Gray,
  look: () => Gray | null,
  tell: (found: Found, moved: number) => void,
): () => void {
  let last: Found | null = null;
  let before: Gray | null = null;
  let moved = 1;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let isOver = false;
  let worker: Worker | null = null;
  const edges = edgesOf(earlier);

  const found = (one: Found) => {
    if (isOver) return;
    last = one;
    tell(one, moved);
    timer = setTimeout(next, pause);
  };
  const next = () => {
    const live = look();
    if (!live) {
      timer = setTimeout(next, pause);
      return;
    }
    moved = movedBetween(before, live);
    before = live;
    if (worker) worker.postMessage({ live, last } satisfies Job);
    else found(nearest(edges, edgesOf(live), last));
  };
  if (typeof Worker !== "undefined") {
    worker = newWorker();
    worker.addEventListener("message", ({ data }: MessageEvent<Found>) => found(data));
    // Without it the page does the same itself, a little less smoothly.
    worker.addEventListener("error", () => {
      worker?.terminate();
      worker = null;
      clearTimeout(timer);
      if (!isOver) next();
    });
    worker.postMessage({ earlier } satisfies Job);
  }
  timer = setTimeout(next, pause);
  return () => {
    isOver = true;
    clearTimeout(timer);
    worker?.terminate();
  };
}
