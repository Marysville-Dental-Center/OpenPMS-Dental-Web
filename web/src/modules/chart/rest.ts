// SPDX-License-Identifier: AGPL-3.0-or-later
// The rest of an answer that comes in parts, such as the older rows of a long list: one part after the other, kept up to date like every read.
import { useQuery } from "@tanstack/react-query";
import { type Answer, ask } from "../../api/client";
import type { Shown } from "../../api/live";
import type { Operations } from "../../api/types";

type Chart = Operations["getChartModule"];
type Inputs = Omit<Chart, "Answer">;

const nothing: readonly never[] = [];

/**
 * `first` asks for the first part, null for nothing; `next` says from a part how to ask for the one after it, null when that was the last. It
 * belongs to a screen that was opened already, so the audit trail has no second opening.
 */
export function useRest(
  first: Inputs | null,
  next: (part: Chart["Answer"]) => Inputs | null,
  shown: Shown,
): { parts: readonly Chart["Answer"][]; isDone: boolean; isError: boolean; retry: () => void } {
  const { data, isError, refetch } = useQuery({
    queryKey: ["getChartModule", "rest", first],
    enabled: first !== null,
    // By this the app knows which changes make it old (app/data.ts).
    meta: { operation: "getChartModule", shown },
    queryFn: async ({ signal }) => {
      const parts: Chart["Answer"][] = [];
      let asOf: string | null | undefined;
      for (let inputs = first; inputs; ) {
        const part: Answer<Chart["Answer"]> = await ask("getChartModule", inputs, { signal, background: true });
        parts.push(part.data);
        // All of them together are as new as the first one.
        if (asOf === undefined) asOf = part.asOf;
        inputs = next(part.data);
      }
      return { parts, asOf: asOf ?? null };
    },
  });
  return {
    parts: data?.parts ?? nothing,
    isDone: first === null || data !== undefined,
    isError,
    retry: () => void refetch(),
  };
}
