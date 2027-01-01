// SPDX-License-Identifier: AGPL-3.0-or-later
// The numbers in the header: how much waits in Tasks and in CRM. Whoever knows one says so.
import { useEffect, useSyncExternalStore } from "react";

let counts: ReadonlyMap<string, number> = new Map();
const listeners = new Set<() => void>();

function set(place: string, count: number | null): void {
  const next = new Map(counts);
  if (count) next.set(place, count);
  else next.delete(place);
  counts = next;
  for (const listener of listeners) listener();
}

/**
 * `useCount("tasks", number)`: shows the number beside the way in the header that opens this place, as long as the one who says it is there
 * (so it belongs into modules/<module>/over). Nothing and 0 show none.
 */
export function useCount(place: string, count: number | null | undefined): void {
  useEffect(() => set(place, count ?? null), [place, count]);
  useEffect(() => () => set(place, null), [place]);
}

/** By the id of the place. */
export const useCounts = (): ReadonlyMap<string, number> =>
  useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => counts,
  );
