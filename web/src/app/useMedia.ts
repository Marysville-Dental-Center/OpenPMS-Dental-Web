// SPDX-License-Identifier: AGPL-3.0-or-later
import { useCallback, useSyncExternalStore } from "react";

/** Whether the window is as the query says, for what a style sheet can't do: another order, other parts. */
export function useMedia(query: string): boolean {
  const listen = useCallback(
    (listener: () => void) => {
      const list = window.matchMedia(query);
      list.addEventListener("change", listener);
      return () => list.removeEventListener("change", listener);
    },
    [query],
  );
  return useSyncExternalStore(listen, () => window.matchMedia(query).matches);
}

/** No room for all of the header: some of it goes behind "More". */
export const narrow = "(max-width: 68.75rem)";
/** A tablet held upright: the destinations stand at the foot, where the thumbs are. */
export const upright = "(max-width: 52rem)";
/** A phone. */
export const phone = "(max-width: 34rem)";
