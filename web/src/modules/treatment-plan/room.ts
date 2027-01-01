// SPDX-License-Identifier: AGPL-3.0-or-later
// Pat is the column that people look for. Where the list is too narrow to show it, the columns that are mostly empty make room.
import { type RefObject, useLayoutEffect, useState } from "react";
import { flushSync } from "react-dom";
import { useDensity } from "../../app/density";
import { type Arrangement, type Column, inOrder, isShown, narrowest, usualLetters } from "../../ui/grid/arrange";

const spare = ["Done", "Sub"];

/**
 * What the list loses to its border and to a scroll bar, in pixels. The bar counts also while there is none: rows that wrap otherwise could
 * bring it, take the room away, and give it back, without end.
 */
const around = 19;

/**
 * Which columns go for now, so that Pat shows: those of Done and Sub that stand before it. Never one that somebody has shown or hidden
 * themselves. `room` is in pixels at the usual text size, as the widths are.
 */
export function columnsAway<Row>(
  columns: readonly Column<Row>[],
  arrangement: Arrangement,
  room: number,
): readonly string[] {
  const shown = inOrder(columns, arrangement).filter((column) => isShown(column, arrangement));
  const before = shown.slice(0, shown.findIndex((column) => column.id === "Pat") + 1);
  const needed = before.reduce((sum, { id, width }) => sum + Math.max(narrowest, arrangement.widths?.[id] ?? width), 0);
  if (needed <= room) return [];
  return spare.filter((id) => before.some((column) => column.id === id) && arrangement.shown?.[id] === undefined);
}

/** The room for columns in this box, in pixels at the usual text size. It is right before anything is painted, also when the box changes. */
export function useRoom(box: RefObject<HTMLElement | null>): number {
  const density = useDensity();
  const [room, setRoom] = useState(Number.POSITIVE_INFINITY);
  // biome-ignore lint/correctness/useExhaustiveDependencies: the letters have another size with another density
  useLayoutEffect(() => {
    const element = box.current;
    if (!element) return;
    const measure = () => {
      const letters = Number.parseFloat(getComputedStyle(element).fontSize) || usualLetters;
      return ((element.clientWidth - around) * usualLetters) / letters;
    };
    setRoom(measure());
    const observer = new ResizeObserver(() => flushSync(() => setRoom(measure())));
    observer.observe(element);
    return () => observer.disconnect();
  }, [box, density]);
  return room;
}
