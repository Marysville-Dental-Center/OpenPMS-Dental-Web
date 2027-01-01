// SPDX-License-Identifier: AGPL-3.0-or-later
// A page that belongs to a patient, though its address names another record: an image, a claim. Then the frame shows the patient's header.
import { useLayoutEffect, useSyncExternalStore } from "react";

interface Whose {
  PatNum: number;
  /** The tab it stands under, by the id of its place. Nothing for a page that has a head of its own: then the patient's header stays away. */
  tab: string | null;
}

let whose: Whose | null = null;
const listeners = new Set<() => void>();
const set = (next: Whose | null) => {
  whose = next;
  for (const listener of listeners) listener();
};

/** `useWhose(PatNum, "images")` in the page, as soon as it knows. Nothing and `null`: not yet, or nobody's. */
export function useWhose(PatNum: number | null | undefined, tab: string | null): void {
  // Before the page is painted: the frame may have to ask first whether this patient may be opened.
  useLayoutEffect(() => {
    if (!PatNum) return;
    const own = { PatNum, tab };
    set(own);
    return () => {
      if (whose === own) set(null);
    };
  }, [PatNum, tab]);
}

export const useShownWhose = (): Whose | null =>
  useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => whose,
  );
