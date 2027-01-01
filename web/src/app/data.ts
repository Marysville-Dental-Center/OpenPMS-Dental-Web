// SPDX-License-Identifier: AGPL-3.0-or-later
// Answers of the API in memory, and how they stay true. They are read once and kept until a colleague's change makes them old.
import { keepPreviousData, QueryClient, type UseQueryResult, useQuery } from "@tanstack/react-query";
import { CHANGED_BY } from "../api/changed-by";
import { type Answer, ApiError, ask } from "../api/client";
import { makesOld, type Shown } from "../api/live";
import type { Operations, Schemas } from "../api/types";

type Name = keyof Operations;
type Inputs<N extends Name> = Omit<Operations[N], "Answer">;

interface Meta extends Record<string, unknown> {
  operation?: Name;
  shown?: Shown | undefined;
  /** For what has no operation of its own to go by: the types of the events that make it old (lists.ts). */
  types?: readonly string[];
}

/** An answer in memory. `asOf` is the last event whose change is in it, "series.number", where that is known. */
export type Kept<T> = Answer<T> & { asOf?: string | null };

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

/** "patient.*" and "patient.updated" have something in common, "patient.*" and "patplan.*" have not. */
const overlap = (one: string, other: string): boolean => {
  const [a, b] = [one, other].map((type) => type.replace(/\*$/, "")) as [string, string];
  return a === b || (one.endsWith("*") && b.startsWith(a)) || (other.endsWith("*") && a.startsWith(b));
};

/** Whether a change up to this event is in the answer already: one's own save answers with the screen as it is after it. */
function isIn(data: unknown, event: Schemas["SystemEvent"], series: string | null): boolean {
  const asOf = (data as Partial<Kept<unknown>> | undefined)?.asOf;
  const dot = asOf?.lastIndexOf(".") ?? -1;
  return Boolean(asOf && dot > 0 && asOf.slice(0, dot) === series && event.EventNum <= Number(asOf.slice(dot + 1)));
}

/** Whether an event makes an answer in memory old. */
function concerns({ operation, shown, types }: Meta, event: Schemas["SystemEvent"]): boolean {
  // Something changed that no other event names: of these families, or anything at all.
  if (event.Type === "system.changes_unknown") {
    const families = event.Types;
    if (!families) return true;
    const own = types ?? (operation === "searchPatients" ? ["patient.*"] : changesOf(operation));
    return own.some((type) => families.some((family) => overlap(type, family)));
  }
  if (types) return types.some((type) => overlap(type, event.Type));
  return operation !== undefined && (makesOld(operation, event, shown) || isOwnPatient(operation, shown, event));
}

const changesOf = (operation: Name | undefined): readonly string[] =>
  operation ? (CHANGED_BY[operation] ?? []).flatMap(({ Types }) => Types) : [];

/**
 * A colleague has changed something: what it touches is read again. A hidden tab reads when somebody looks at it. `series` is that of the
 * stream's numbers.
 */
export function takeChange(memory: QueryClient, event: Schemas["SystemEvent"], series: string | null = null): void {
  const isNamed = event.Type !== "system.changes_unknown";
  void memory.invalidateQueries({
    predicate: ({ meta, state }) =>
      meta !== undefined && concerns(meta as Meta, event) && !(isNamed && isIn(state.data, event, series)),
    refetchType: document.hidden ? "none" : "active",
  });
}
