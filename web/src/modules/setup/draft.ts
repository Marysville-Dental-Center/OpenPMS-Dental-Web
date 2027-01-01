// SPDX-License-Identifier: AGPL-3.0-or-later
// What is typed on a page that is read anew meanwhile. What a colleague saves shows by itself where nothing was typed; where something was,
// it stays, and before it is saved it is put beside theirs: only what both have changed is asked about.
import { useCallback, useRef, useState } from "react";
import { merged } from "../../app/form";

/** Said instead of saving; the next time it is saved. */
export const bothChanged =
  "Someone else changed the same thing just now. Yours still stands here; saving again puts it in place of theirs.";
export const changedSince = "Someone else has changed this just now. Close it, look at it, and change it again.";

/** What a value is by now, for what goes on after a question: what was asked about may have changed while it stood. */
export function useNewest<T>(value: T): () => T {
  const newest = useRef(value);
  newest.current = value;
  return useCallback(() => newest.current, []);
}

export const isLike = (one: unknown, other: unknown) => JSON.stringify(one) === JSON.stringify(other);

export interface Typing<F> {
  mine: F;
  isChanged: boolean;
  /** With a function: on what stands there when it is called, for a panel that was opened before. */
  set: (change: Partial<F> | ((mine: F) => Partial<F>)) => void;
  /** Just before a save: one's own beside the newest of the others. With a fault nothing is to be saved yet. */
  newest: () => { mine: F; fault: string | null };
  /** As it is stored: after a save, or to give up what was typed. */
  reset: () => void;
}

export function useTyping<F extends object>(stored: F): Typing<F> {
  const [{ before, mine }, setNow] = useState({ before: stored, mine: stored });
  const isChanged = !isLike(mine, before);
  const isOld = !isLike(before, stored);
  // What only one of the two has changed goes together at once. What both have waits for the save, which says so.
  const next = isOld ? merged(before, mine, stored) : null;
  if (next && next.clashes.length === 0)
    setNow({ before: stored, mine: isLike(next.mine, stored) ? stored : next.mine });
  return {
    mine,
    isChanged,
    set: (change) =>
      setNow((now) => ({
        ...now,
        mine: { ...now.mine, ...(typeof change === "function" ? change(now.mine) : change) },
      })),
    newest: () => {
      if (!next) return { mine, fault: null };
      setNow({ before: stored, mine: next.mine });
      return { mine: next.mine, fault: next.clashes.length > 0 ? bothChanged : null };
    },
    reset: () => setNow({ before: stored, mine: stored }),
  };
}
