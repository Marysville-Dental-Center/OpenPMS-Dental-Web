// SPDX-License-Identifier: AGPL-3.0-or-later
// Answers of the API in memory, and how they stay true. They are read once and kept until a colleague's change makes them old.
import { keepPreviousData, QueryClient, type UseQueryResult, useQuery } from "@tanstack/react-query";
import { type Answer, ApiError, ask } from "../api/client";
import { makesOld, type Shown } from "../api/live";
import type { Operations, Schemas } from "../api/types";

type Name = keyof Operations;
type Inputs<N extends Name> = Omit<Operations[N], "Answer">;

interface Meta extends Record<string, unknown> {
  operation: Name;
  shown: Shown | undefined;
}

/** One for each person who signs in, so that nothing of one is left for the next. */
export const newMemory = (): QueryClient =>
  new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: Number.POSITIVE_INFINITY,
        gcTime: 10 * 60_000,
        networkMode: "always",
        // Reads only. Twice for a server that is away for a moment, never for an answer that says no.
        retry: (count, error) => count < 2 && (!(error instanceof ApiError) || error.status >= 502),
      },
    },
  });

/**
 * Reads an operation of the API and keeps its answer up to date. `shown` says which patients and days are on the screen, so that other
 * people's changes don't make it read for nothing.
 */
export function useApi<N extends Name>(
  name: N,
  inputs: Inputs<N>,
  { shown, isOn = true, keepsLast = false }: { shown?: Shown; isOn?: boolean; keepsLast?: boolean } = {},
): UseQueryResult<Answer<Operations[N]["Answer"]>> {
  return useQuery({
    queryKey: [name, inputs],
    enabled: isOn,
    meta: { operation: name, shown } satisfies Meta,
    queryFn: async ({ client, queryKey, signal }) => {
      const before = client.getQueryData<Answer<Operations[N]["Answer"]>>(queryKey);
      const options = { signal, background: before !== undefined, ...(before?.etag && { ifNoneMatch: before.etag }) };
      // The types of `ask` ask for inputs only where there are any; here they always come.
      const now = await (
        ask as (name: N, inputs: Inputs<N>, options: object) => Promise<Answer<Operations[N]["Answer"]>>
      )(name, inputs, options);
      return now.notModified && before ? before : now;
    },
    ...(keepsLast && { placeholderData: keepPreviousData }),
  }) as UseQueryResult<Answer<Operations[N]["Answer"]>>;
}

/** What the specification says nothing about: a patient whose name stands on the screen is changed by `patient.` events. */
const isOwnPatient = (operation: Name, shown: Shown | undefined, event: Schemas["SystemEvent"]): boolean =>
  operation === "searchPatients" &&
  event.Type.startsWith("patient.") &&
  typeof event.PatNum === "number" &&
  (shown?.PatNums?.includes(event.PatNum) ?? false);

/** A colleague has changed something: what it touches is read again. A hidden tab reads when somebody looks at it. */
export function takeChange(memory: QueryClient, event: Schemas["SystemEvent"]): void {
  void memory.invalidateQueries({
    predicate: ({ meta }) => {
      const { operation, shown } = (meta ?? {}) as Partial<Meta>;
      return operation !== undefined && (makesOld(operation, event, shown) || isOwnPatient(operation, shown, event));
    },
    refetchType: document.hidden ? "none" : "active",
  });
}
