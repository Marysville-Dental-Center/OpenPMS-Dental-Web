// SPDX-License-Identifier: AGPL-3.0-or-later
// Which mount's layout is being edited. Its button stands in the mount's menu and in its details beside the page, and a double click on a text in
// the mount asks for it too. In memory only, and as long as the page is open.
import { useSyncExternalStore } from "react";

export interface Wanted {
  mountNum: number;
  /** The slot or text to begin with. */
  slot?: number | undefined;
}

let now: Wanted | null = null;
const listeners = new Set<() => void>();

/** Null: it is over. */
export function editLayout(wanted: Wanted | null): void {
  now = wanted;
  for (const listener of listeners) listener();
}
export const useLayoutWanted = (): Wanted | null =>
  useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => now,
  );
