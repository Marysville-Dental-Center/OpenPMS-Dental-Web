// SPDX-License-Identifier: AGPL-3.0-or-later
// Reads lines of the audit trail, page by page. They are in the memory of the page that shows them and nowhere else, as the server wants them
// never kept: who comes back reads them anew.
import { useCallback, useEffect, useState } from "react";
import type { Answer } from "../../../api/client";
import type { Schemas } from "../../../api/types";
import type { Line } from "./trail";

/** The most lines of one answer. */
const atOnce = 1_000;

export type ReadPage = (
  page: { After?: string; Limit: number },
  signal: AbortSignal,
) => Promise<Answer<Schemas["AuditTrailLines"]>>;

interface State {
  /** The newest first. Nothing until the first answer. */
  lines: readonly Line[] | undefined;
  /** More fit than were asked for. */
  hasMore: boolean;
  isReading: boolean;
  /** With lines: the later ones couldn't be read. */
  error: unknown;
}

/** `read` must stay the same as long as the same is asked. Nothing is read without it. */
export function useTrail(read: ReadPage | null, rows = Number.POSITIVE_INFINITY): State & { again: () => void } {
  const [state, setState] = useState<State>({ lines: undefined, hasMore: false, isReading: true, error: null });
  const [turn, setTurn] = useState(0);
  // biome-ignore lint/correctness/useExhaustiveDependencies: each turn reads once more
  useEffect(() => {
    if (!read) return;
    const leaving = new AbortController();
    const { signal } = leaving;
    setState((before) => ({ ...before, isReading: true, error: null }));
    const readAll = async () => {
      let lines: readonly Line[] = [];
      let after: string | null = null;
      try {
        do {
          const page: Parameters<ReadPage>[0] = {
            ...(after && { After: after }),
            Limit: Math.min(atOnce, rows - lines.length),
          };
          const { Items, Next }: Schemas["AuditTrailLines"] = (await read(page, signal)).data;
          if (signal.aborted) return;
          lines = [...lines, ...Items];
          // The same mark twice would go round for ever.
          const goesOn: boolean = Next !== null && Next !== after && lines.length < rows;
          setState({ lines, hasMore: Next !== null, isReading: goesOn, error: null });
          after = goesOn ? Next : null;
        } while (after);
      } catch (error) {
        if (signal.aborted) return;
        // What was there before belongs to other filters.
        setState({ lines: lines.length > 0 ? lines : undefined, hasMore: true, isReading: false, error });
      }
    };
    void readAll();
    return () => leaving.abort();
  }, [read, rows, turn]);
  const again = useCallback(() => setTurn((count) => count + 1), []);
  return { ...state, again };
}
