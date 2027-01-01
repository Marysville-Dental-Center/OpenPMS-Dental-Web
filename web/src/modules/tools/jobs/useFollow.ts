// SPDX-License-Identifier: AGPL-3.0-or-later
// Follows something that the server does by itself for a while. Its number stands in the address, so who leaves and comes back sees it again.
import { useEffect, useState } from "react";
import { ApiError } from "../../../api/client";

/** Between two looks, in milliseconds. */
const pause = 1_500;
/** So often a look may fail, one after the other, before nobody waits any longer. */
const most = 20;

/** `read` and `isGoing` stand outside of the component. Nothing is changed by looking. */
export function useFollow<Run>(
  RunNum: number | null,
  read: (RunNum: number, signal: AbortSignal) => Promise<Run>,
  isGoing: (run: Run) => boolean,
): { run: Run | null; error: unknown; again: () => void } {
  const [state, setState] = useState<{ of: number | null; run: Run | null; error: unknown }>({
    of: null,
    run: null,
    error: null,
  });
  const [turn, setTurn] = useState(0);
  // biome-ignore lint/correctness/useExhaustiveDependencies: each turn looks anew
  useEffect(() => {
    if (RunNum === null) return;
    const leaving = new AbortController();
    const { signal } = leaving;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let failed = 0;
    const look = async () => {
      try {
        const run = await read(RunNum, signal);
        if (signal.aborted) return;
        failed = 0;
        setState({ of: RunNum, run, error: null });
        if (!isGoing(run)) return;
      } catch (error) {
        if (signal.aborted) return;
        failed += 1;
        if (failed >= most || (error instanceof ApiError && error.status < 500)) {
          setState((before) => ({ of: RunNum, run: before.of === RunNum ? before.run : null, error }));
          return;
        }
      }
      timer = setTimeout(() => void look(), pause);
    };
    void look();
    return () => {
      leaving.abort();
      clearTimeout(timer);
    };
  }, [RunNum, turn, read, isGoing]);
  const isOwn = state.of === RunNum;
  return {
    run: isOwn ? state.run : null,
    error: isOwn ? state.error : null,
    again: () => setTurn((count) => count + 1),
  };
}

export const runIn = (text: string | undefined): number | null =>
  text && /^[1-9]\d{0,14}$/.test(text) ? Number(text) : null;
