// SPDX-License-Identifier: AGPL-3.0-or-later
// What one reads in a list stays where it is on the screen, also when rows come above it: older ones, or a colleague's.
import type { Virtualizer } from "@tanstack/react-virtual";
import { type RefObject, useLayoutEffect, useRef } from "react";
import type { Sorting } from "./arrange";
import type { Key } from "./select";

export function usePlace<Row>(
  scroller: RefObject<HTMLDivElement | null>,
  virtual: Virtualizer<HTMLDivElement, Element>,
  rows: readonly Row[],
  rowKey: (row: Row) => Key,
  sorting: Sorting | null | undefined,
  /** How high the head is, which stands over the first row. */
  head: number,
  startsAtEnd: boolean,
): { onScroll: () => void } {
  /** The first row in view and how far it is scrolled out of it. */
  const place = useRef<{ key: Key; by: number } | null>(null);
  const isAtEnd = useRef(startsAtEnd);
  const before = useRef({ rows, sorting });
  /** Before the list has rows and its first place, nobody has scrolled. */
  const isReady = useRef(false);

  const onScroll = () => {
    const element = scroller.current;
    if (!element || !isReady.current) return;
    const { scrollTop, scrollHeight, clientHeight } = element;
    isAtEnd.current = startsAtEnd && scrollHeight - clientHeight - scrollTop < 4;
    const first = virtual.getVirtualItemForOffset(scrollTop + head);
    const row = first && rows[first.index];
    place.current = row && scrollTop > 0 ? { key: rowKey(row), by: scrollTop + head - first.start } : null;
  };

  useLayoutEffect(() => {
    const last = before.current;
    before.current = { rows, sorting };
    if (rows.length === 0) return;
    isReady.current = true;
    if (isAtEnd.current) {
      virtual.scrollToIndex(rows.length - 1, { align: "end" });
      return;
    }
    const kept = place.current;
    // Whoever sorts wants to see another order, from where they are.
    if (!kept || last.rows === rows || last.sorting !== sorting) return;
    const index = rows.findIndex((row) => rowKey(row) === kept.key);
    const start = index < 0 ? undefined : virtual.measurementsCache[index]?.start;
    if (start === undefined) return;
    const top = start - head + kept.by;
    if (scroller.current && Math.abs(scroller.current.scrollTop - top) > 1) virtual.scrollToOffset(top);
  }, [rows, rowKey, sorting, virtual, scroller, head]);

  return { onScroll };
}
