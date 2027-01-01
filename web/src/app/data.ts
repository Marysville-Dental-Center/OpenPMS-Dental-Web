// SPDX-License-Identifier: AGPL-3.0-or-later
// Answers of the API in memory, and how they stay true. They are read once and kept until a colleague's change makes them old.
import { keepPreviousData, QueryClient, type UseQueryResult, useQuery } from "@tanstack/react-query";
import { CHANGED_BY } from "../api/changed-by";
import { type Answer, ApiError, ask } from "../api/client";
import { makesOld, type Shown } from "../api/live";
import type { Operations, Schemas } from "../api/types";

type Name = keyof Operations;
type Event = Schemas["SystemEvent"];
type Inputs<N extends Name> = Omit<Operations[N], "Answer">;

interface Meta extends Record<string, unknown> {
  operation?: Name;
  shown?: Shown | undefined;
  /** For what has no operation of its own to go by: the types of the events that make it old (lists.ts). */
  types?: readonly string[];
}

/** What the stream has said of late. An answer that was on its way meanwhile may be from before it. */
interface Heard {
  series: string | null;
  events: { event: Event; at: number }[];
}
const heard = new WeakMap<QueryClient, Heard>();
const heardBy = (memory: QueryClient): Heard => heard.get(memory) ?? { series: null, events: [] };
/** So long an event can matter to an answer that was asked for before it, in milliseconds. */
const late = 15_000;

/** One for each person who signs in, so that nothing of one is left for the next. */
export function newMemory(): QueryClient {
  const memory = new QueryClient({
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
  memory.getQueryCache().subscribe((told) => {
    if (told.type !== "updated" || told.action.type !== "success") return;
    const { queryKey, queryHash, meta, state } = told.query;
    const { series, events } = heardBy(memory);
    const isMissing = ({ event, at }: Heard["events"][number]) =>
      Date.now() - at < late &&
      isBefore(state.data, event, series) &&
      meta &&
      concerns(meta as Meta, event, state.data);
    if (!events.some(isMissing)) return;
    // Not at once: the change may still be on its way into the answers.
    setTimeout(() => {
      const now = memory.getQueryCache().get(queryHash);
      if (now && events.some(({ event }) => isBefore(now.state.data, event, series)))
        void memory.invalidateQueries({ queryKey, exact: true });
    }, 500);
  });
  return memory;
}

/**
 * Reads an operation of the API and keeps its answer up to date. `shown` says which patients and days are on the screen, so that other
 * people's changes don't make it read for nothing. `isReread`: the same patient's screen, only another day or part of it, so that the audit
 * trail doesn't say that somebody opened the patient again.
 */
export function useApi<N extends Name>(
  name: N,
  inputs: Inputs<N>,
  {
    shown,
    isOn = true,
    keepsLast = false,
    isReread = false,
  }: { shown?: Shown; isOn?: boolean; keepsLast?: boolean; isReread?: boolean } = {},
): UseQueryResult<Answer<Operations[N]["Answer"]>> {
  return useQuery({
    queryKey: [name, inputs],
    enabled: isOn,
    meta: { operation: name, shown } satisfies Meta,
    queryFn: async ({ client, queryKey, signal }) => {
      const before = client.getQueryData<Answer<Operations[N]["Answer"]>>(queryKey);
      const options = {
        signal,
        background: isReread || before !== undefined,
        ...(before?.etag && { ifNoneMatch: before.etag }),
      };
      // The types of `ask` ask for inputs only where there are any; here they always come.
      const now = await (
        ask as (name: N, inputs: Inputs<N>, options: object) => Promise<Answer<Operations[N]["Answer"]>>
      )(name, inputs, options);
      return now.notModified && before ? { ...before, asOf: now.asOf } : now;
    },
    ...(keepsLast && { placeholderData: keepPreviousData }),
  }) as UseQueryResult<Answer<Operations[N]["Answer"]>>;
}

/** What the specification says nothing about: a patient whose name stands on the screen is changed by `patient.` events. */
const isOwnPatient = (operation: Name, shown: Shown | undefined, event: Event): boolean =>
  operation === "searchPatients" &&
  event.Type.startsWith("patient.") &&
  typeof event.PatNum === "number" &&
  (shown?.PatNums?.includes(event.PatNum) ?? false);

/** "patient.*" and "patient.updated" have something in common, "patient.*" and "patplan.*" have not. */
const overlap = (one: string, other: string): boolean => {
  const [a, b] = [one, other].map((type) => type.replace(/\*$/, "")) as [string, string];
  return a === b || (one.endsWith("*") && b.startsWith(a)) || (other.endsWith("*") && a.startsWith(b));
};

/** The number of the last event whose change is in the answer, if it is of this series. */
function numberOf(data: unknown, series: string | null): number | null {
  const asOf = (data as Partial<Answer<unknown>> | undefined)?.asOf;
  const dot = asOf?.lastIndexOf(".") ?? -1;
  return asOf && dot > 0 && asOf.slice(0, dot) === series ? Number(asOf.slice(dot + 1)) : null;
}
/** It is in the answer already: one's own save answers with the screen as it is after it. */
const isIn = (data: unknown, event: Event, series: string | null): boolean =>
  event.EventNum <= (numberOf(data, series) ?? -1);
/** It is surely not in the answer, or not surely in it. */
const isBefore = (data: unknown, event: Event, series: string | null): boolean =>
  event.EventNum > (numberOf(data, series) ?? Number.POSITIVE_INFINITY);

/** Whether an event makes an answer in memory old. */
function concerns({ operation, shown: told, types }: Meta, event: Event, data: unknown): boolean {
  // Most answers say themselves whose they are.
  const covers = (data as Partial<Answer<{ Covers?: { PatNums?: readonly number[] } }>> | undefined)?.data?.Covers;
  const shown = covers?.PatNums ? { PatNums: covers.PatNums, ...told } : told;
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

/** The stream begins. What was read before may be older than the first change that it tells. */
export function takePosition(memory: QueryClient, { Series, EventNum }: { Series: string; EventNum: number }): void {
  heard.set(memory, { series: Series, events: [] });
  void memory.invalidateQueries({
    predicate: ({ meta, state }) =>
      meta !== undefined && state.dataUpdatedAt > 0 && (numberOf(state.data, Series) ?? -1) < EventNum,
  });
}

/** A colleague has changed something: what it touches is read again. A hidden tab reads when somebody looks at it. */
export function takeChange(memory: QueryClient, event: Event): void {
  const { series, events } = heardBy(memory);
  const at = Date.now();
  heard.set(memory, { series, events: [...events.filter((one) => at - one.at < late), { event, at }] });
  const isNamed = event.Type !== "system.changes_unknown";
  void memory.invalidateQueries({
    predicate: ({ meta, state }) =>
      meta !== undefined && concerns(meta as Meta, event, state.data) && !(isNamed && isIn(state.data, event, series)),
    refetchType: document.hidden ? "none" : "active",
  });
}
