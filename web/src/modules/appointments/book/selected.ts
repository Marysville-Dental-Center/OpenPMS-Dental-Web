// SPDX-License-Identifier: AGPL-3.0-or-later
// Which appointment the panel shows, so that the book can mark it.
import { useEffect, useLayoutEffect, useRef, useSyncExternalStore } from "react";
import { useIsCovered } from "../../../ui/covered";

let shown: number | null = null;
const listeners = new Set<() => void>();

function set(number: number | null): void {
  shown = number;
  for (const listener of listeners) listener();
}

const listen = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

export const useShownAppointment = (): number | null => useSyncExternalStore(listen, () => shown);

/** Now, and not as it was when a question was asked. */
export const isShown = (number: number): boolean => shown === number;

let mover: ((AptNum: number) => void) | null = null;

/** For the book: what the button Move of the panel does. */
export function useMoves(move: (AptNum: number) => void): void {
  const last = useRef(move);
  last.current = move;
  useEffect(() => {
    mover = (AptNum) => last.current(AptNum);
    set(shown);
    return () => {
      mover = null;
      set(shown);
    };
  }, []);
}

/** Nothing where the panel stands beside another page than the book. */
export const useMove = (): ((AptNum: number) => void) | null => useSyncExternalStore(listen, () => mover);

/** For the panel: this appointment is open, as long as the panel shows. Below another one it waits, and is marked again when it comes back. */
export function useShows(number: number): void {
  const isCovered = useIsCovered();
  // In the same step in which the panel goes or is covered, so that an action that ends then leaves the panel that shows now as it is.
  useLayoutEffect(() => {
    if (isCovered) return;
    set(number);
    return () => {
      if (shown === number) set(null);
    };
  }, [number, isCovered]);
}
