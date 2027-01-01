// SPDX-License-Identifier: AGPL-3.0-or-later
// Which appointment the panel shows, so that the book can mark it.
import { useEffect, useSyncExternalStore } from "react";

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

/** For the panel: this appointment is open, as long as the panel is there. */
export function useShows(number: number): void {
  useEffect(() => {
    set(number);
    return () => {
      if (shown === number) set(null);
    };
  }, [number]);
}
