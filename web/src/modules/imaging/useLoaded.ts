// SPDX-License-Identifier: AGPL-3.0-or-later
import { useCallback, useEffect, useRef, useState } from "react";

export type Loaded<T> = { is: "waiting" } | { is: "failed"; error: unknown } | { is: "here"; value: T };

/**
 * Reads something that isn't kept in memory: a file, or whether a signature is valid. It is read again when `version` changes. With
 * `keepsLast` the one before shows until then. Whoever uses it gives the part a `key` of its own for each image, so that an answer can't
 * show with another one.
 */
export function useLoaded<T>(
  load: (signal: AbortSignal) => Promise<T>,
  version: string,
  { keepsLast = false }: { keepsLast?: boolean } = {},
): Loaded<T> & { again: () => void } {
  const [state, setState] = useState<{ version: string; now: Loaded<T> }>({ version, now: { is: "waiting" } });
  const [count, setCount] = useState(0);
  const latest = useRef(load);
  latest.current = load;

  // biome-ignore lint/correctness/useExhaustiveDependencies: asked for again by version and by "Retry"
  useEffect(() => {
    const stop = new AbortController();
    const take = (now: Loaded<T>) => !stop.signal.aborted && setState({ version, now });
    latest.current(stop.signal).then(
      (value) => take({ is: "here", value }),
      (error) => take({ is: "failed", error }),
    );
    return () => stop.abort();
  }, [version, count]);

  const again = useCallback(() => {
    setState((before) => ({ ...before, now: { is: "waiting" } }));
    setCount((before) => before + 1);
  }, []);
  const isOld = state.version !== version && !keepsLast;
  return { ...(isOld ? { is: "waiting" as const } : state.now), again };
}
