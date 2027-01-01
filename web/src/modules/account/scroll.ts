// SPDX-License-Identifier: AGPL-3.0-or-later
// Lists that open at their end, as their newest rows are the last. The grid has no handle for this, so it is found in its box.
import { type RefObject, useLayoutEffect, useRef } from "react";

const gridIn = (box: HTMLElement | null) => box?.querySelector<HTMLElement>('[role="grid"]');
/** So many drawings one after the other without a change: then all rows in view are measured. */
const still = 4;
const most = 60;

/**
 * Goes to the end of the list, once for each `about`, and again as long as the rows there still get their heights, unless somebody scrolls.
 * When rows are added above, what one sees stays where it is; at the end it stays at the end.
 */
export function useEnd(box: RefObject<HTMLElement | null>, keys: readonly unknown[], about: string): void {
  const seen = useRef({ about: "", first: undefined as unknown, height: 0, isAtEnd: false });
  const [first] = keys;
  const count = keys.length;

  // The height before the next change: rows get theirs when they come into view.
  useLayoutEffect(() => {
    const grid = gridIn(box.current);
    if (!grid) return;
    const note = () => {
      seen.current.height = grid.scrollHeight;
      seen.current.isAtEnd = grid.scrollTop + grid.clientHeight >= grid.scrollHeight - 2;
    };
    const observer = new ResizeObserver(note);
    for (const part of grid.querySelectorAll('[role="rowgroup"]')) observer.observe(part);
    grid.addEventListener("scroll", note, { passive: true });
    return () => {
      observer.disconnect();
      grid.removeEventListener("scroll", note);
    };
  }, [box]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: with each change of the rows, not with each drawing
  useLayoutEffect(() => {
    const grid = gridIn(box.current);
    if (!grid || count === 0) return;
    const before = seen.current;
    const isNew = before.about !== about;
    if (!isNew && !before.isAtEnd) {
      if (before.first !== first) grid.scrollTop += grid.scrollHeight - before.height;
      seen.current = { ...before, first, height: grid.scrollHeight };
      return;
    }
    let [height, same, drawn, frame] = [0, 0, 0, 0];
    const toEnd = () => {
      same = grid.scrollHeight === height ? same + 1 : 0;
      height = grid.scrollHeight;
      grid.scrollTop = height;
      seen.current = { about, first, height, isAtEnd: true };
      if (same < still && drawn++ < most) frame = requestAnimationFrame(toEnd);
    };
    toEnd();
    const stop = () => cancelAnimationFrame(frame);
    const events = ["wheel", "pointerdown", "keydown"] as const;
    for (const name of events) grid.addEventListener(name, stop, { passive: true });
    return () => {
      stop();
      for (const name of events) grid.removeEventListener(name, stop);
    };
  }, [first, count, about]);
}

/** Brings the row with this number into view, also one that isn't drawn yet. */
export function showRow(box: HTMLElement | null, index: number, count: number): void {
  const grid = gridIn(box);
  if (!grid || index < 0) return;
  let tries = 0;
  const look = () => {
    const row = grid.querySelector<HTMLElement>(`[data-row="${index}"]`);
    if (row) row.scrollIntoView({ block: "center" });
    else grid.scrollTop = (index / count) * grid.scrollHeight - grid.clientHeight / 2;
    // Once more when it is there: the rows above it have got their heights meanwhile.
    if (tries++ < 8) requestAnimationFrame(look);
  };
  look();
}
