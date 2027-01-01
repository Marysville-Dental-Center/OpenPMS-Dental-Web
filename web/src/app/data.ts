// SPDX-License-Identifier: AGPL-3.0-or-later
// Answers of the API in memory, and how they stay true. They are read once and kept until a colleague's change makes them old.
import {
  hashKey,
  keepPreviousData,
  QueryClient,
  type QueryFunctionContext,
  type QueryKey,
  type UseQueryResult,
  useQueries,
  useQuery,
} from "@tanstack/react-query";
import { useEffect, useMemo } from "react";
import { type Answer, ApiError, ask } from "../api/client";
import { makesOld, type Shown } from "../api/live";
import { tables } from "../api/tables";
import type { Operations, Schemas } from "../api/types";

type Name = keyof Operations;
type Event = Schemas["SystemEvent"];
type Inputs<N extends Name> = Omit<Operations[N], "Answer">;

interface Meta extends Record<string, unknown> {
  operation?: Name;
  shown?: Shown | undefined;
  /** For what has no operation of its own to go by: the types of the events that make it old (lists.ts). */
  types?: readonly string[];
  /** With `types`: only of this patient, or of nobody. */
  of?: number | undefined;
  /** No event makes it old (`isUntold`). */
  isUntold?: boolean;
}

/**
 * These stay as they are as long as somebody is signed in, or somebody else sees to them: the frame hears when the session has changed, a new
 * server brings a new page, and a patient's name goes by its own rule (`isOwnPatient`).
 */
const steady: ReadonlySet<Name> = new Set<Name>(["getAuthMe", "getCapabilities", "searchPatients"]);
/** Nobody tells when this answer gets old: neither the specification nor the page that reads it. */
function isUntold(name: Name, old: Old | undefined): boolean {
  const all = tables();
  return all !== undefined && old === undefined && !steady.has(name) && all.CHANGED_BY[name] === undefined;
}
/** Parts of one page that ask for the same while it opens share an answer that is so young, in milliseconds. */
const young = 2_000;

/** What makes an answer old whose operation says nothing about it in the specification. */
export type Old<N extends Name = Name> =
  /** The types of the events, "claim.*"; with a patient only theirs. */
  | { types: readonly string[]; PatNum?: number }
  /** The same as another operation, which does say it. */
  | { as: N };

/** What the stream has said of late. An answer that was on its way meanwhile may be from before it. */
interface Heard {
  series: string | null;
  events: { event: Event; at: number }[];
}
const heard = new WeakMap<QueryClient, Heard>();
const heardBy = (memory: QueryClient): Heard => heard.get(memory) ?? { series: null, events: [] };
/** So long an event can matter to an answer that was asked for before it, in milliseconds. */
const late = 15_000;

// ---- What comes close together is one read ----

/** What is to be read again, and how many saves are on their way: one's own changes are told before the answer that brings the new screen. */
interface Waiting {
  events: Event[];
  keys: string[];
  saves: number;
  /** When the first of these came. */
  since: number;
  timer: ReturnType<typeof setTimeout> | undefined;
  /** By the read that is on its way already: what its answer has to have in it, or it is read once more. */
  coming: Map<string, Event[]>;
}
const waiting = new WeakMap<QueryClient, Waiting>();
function waitingIn(memory: QueryClient): Waiting {
  const now = waiting.get(memory) ?? { events: [], keys: [], saves: 0, since: 0, timer: undefined, coming: new Map() };
  waiting.set(memory, now);
  return now;
}
/** So long it is quiet before the read, in milliseconds; while more and more comes, or a save takes its time, nobody waits longer than that. */
const pause = { quiet: 200, most: 1_000, save: 5_000 } as const;

function readSoon(memory: QueryClient, { events = [], keys = [] }: Partial<Pick<Waiting, "events" | "keys">>): void {
  const now = waitingIn(memory);
  if (now.events.length + now.keys.length === 0) now.since = Date.now();
  now.events.push(...events);
  now.keys.push(...keys);
  if (now.events.length + now.keys.length === 0) return;
  clearTimeout(now.timer);
  // What a save has changed beside its own screen is read as soon as it is answered: nobody shall see it as it was.
  if (now.keys.length > 0 && now.saves === 0) {
    readNow(memory);
    return;
  }
  const left = now.since + (now.saves > 0 ? pause.save : pause.most) - Date.now();
  now.timer = setTimeout(() => readNow(memory), Math.max(0, now.saves > 0 ? left : Math.min(pause.quiet, left)));
}

function readNow(memory: QueryClient): void {
  const { events, keys, coming } = waitingIn(memory);
  Object.assign(waitingIn(memory), { events: [], keys: [], timer: undefined });
  const { series } = heardBy(memory);
  const marked = new Set<string>();
  const read = new Set(keys);
  for (const { queryHash, meta, state } of memory.getQueryCache().getAll()) {
    const old = events.filter((event) => isOld(meta, event, state.data, series));
    if (old.length === 0) continue;
    // A save's answer may have brought an older state meanwhile, which counts as fresh: it is marked again. So whoever comes back, or looks at a
    // hidden tab, reads it.
    marked.add(queryHash);
    // What is on its way and says how new it is, is judged when it is there.
    if (state.fetchStatus === "fetching" && numberOf(state.data, series) !== null && old.every(isNamed))
      coming.set(queryHash, [...(coming.get(queryHash) ?? []), ...old]);
    else if (!document.hidden) read.add(queryHash);
  }
  void memory.invalidateQueries({ predicate: ({ queryHash }) => marked.has(queryHash), refetchType: "none" });
  void memory.invalidateQueries({
    predicate: ({ queryHash }) => read.has(queryHash) && !isLeft(memory, queryHash),
    refetchType: "active",
  });
}

/** Reads these again at once, or as soon as the save that is on its way is answered, together with what else has to be read. */
export const readAgain = (memory: QueryClient, ...keys: readonly QueryKey[]): void =>
  readSoon(memory, { keys: keys.map((key) => hashKey(key)) });

/** A save is on its way, and its answer brings the screen: until then no change is read, for it may be one's own. Gives back what ends it. */
export function holdReads(memory: QueryClient): () => void {
  waitingIn(memory).saves += 1;
  readSoon(memory, {});
  return () => {
    waitingIn(memory).saves -= 1;
    readSoon(memory, {});
  };
}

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
    if (told.type !== "updated" || told.action.type !== "success" || isLeft(memory, told.query.queryHash)) return;
    const { meta, state } = told.query;
    const { series, events } = heardBy(memory);
    const isMissing = ({ event, at }: Heard["events"][number]) =>
      Date.now() - at < late &&
      isBefore(state.data, event, series) &&
      meta &&
      concerns(meta as Meta, event, state.data);
    const { coming } = waitingIn(memory);
    const promised = coming.get(told.query.queryHash) ?? [];
    coming.delete(told.query.queryHash);
    const missing = [
      ...events.filter(isMissing).map(({ event }) => event),
      ...promised.filter((event) => !isIn(state.data, event, series)),
    ];
    // Not at once: the change may still be on its way into the answers.
    if (missing.length > 0) setTimeout(() => readSoon(memory, { events: missing }), 300);
  });
  return memory;
}

/**
 * Reads an operation of the API and keeps its answer up to date. `shown` says which patients and days are on the screen, so that other
 * people's changes don't make it read for nothing.
 *
 * `opens` is for the main read of a patient's page: the patient's number. The audit trail has a line for each time that somebody opens a
 * patient, so on entering the page, and for another patient, it is asked anew even when the answer is in memory, which shows meanwhile.
 * Everything after that on the same page, such as another day, is no second opening. `isReread` says the same of a read beside the main one.
 *
 * `old` is for the reads whose operation has no `x-changed-by` in the specification: what makes them old, or `{ types: [] }` for what never
 * changes. Without it nobody hears of a change, so such an answer is never kept: it is read anew each time that something opens, never shown as it
 * was before, and read again after each save of one's own.
 */
export function useApi<N extends Name>(
  name: N,
  inputs: Inputs<N>,
  {
    shown,
    isOn = true,
    keepsLast = false,
    isReread = false,
    opens,
    old,
  }: { shown?: Shown; isOn?: boolean; keepsLast?: boolean; isReread?: boolean; opens?: number; old?: Old } = {},
): UseQueryResult<Answer<Operations[N]["Answer"]>> {
  /** One for each time that the page is entered with a patient. It is done when the API has answered. */
  const opening = useMemo(() => ({ of: opens, isDone: opens === undefined }), [opens]);
  const untold = isUntold(name, old);
  const key = hashKey([name, inputs]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: another record is opened at another time
  const openedAt = useMemo(() => Date.now(), [key, isOn]);
  const result = useQuery({
    queryKey: [name, inputs],
    enabled: isOn,
    ...(untold && { gcTime: 0, staleTime: young, refetchOnWindowFocus: false }),
    meta: {
      operation: old && "as" in old ? old.as : name,
      shown,
      isUntold: untold,
      ...(old && "types" in old && { types: old.types, of: old.PatNum }),
    } satisfies Meta,
    queryFn: async ({ client, queryKey, signal }) => {
      const before = client.getQueryData<Answer<Operations[N]["Answer"]>>(queryKey);
      const isOpened = opens === undefined ? isReread : opening.isDone;
      // By itself, because something changed; or somebody goes on in a patient who is open already: no opening, but somebody is here.
      const isByItself = before !== undefined && (opens === undefined || isOpened);
      const options = {
        signal,
        background: isByItself || (isOpened && "reread"),
        ...(before?.etag && { ifNoneMatch: before.etag }),
      };
      // The types of `ask` ask for inputs only where there are any; here they always come.
      const now = await (
        ask as (name: N, inputs: Inputs<N>, options: object) => Promise<Answer<Operations[N]["Answer"]>>
      )(name, inputs, options).catch((error: unknown) => {
        // A patient whom one may not open: the audit trail has that too.
        if (error instanceof ApiError && error.status === 403) opening.isDone = true;
        throw error;
      });
      opening.isDone = true;
      return now.notModified && before ? { ...before, asOf: now.asOf } : now;
    },
    ...(keepsLast && { placeholderData: keepPreviousData }),
  }) as UseQueryResult<Answer<Operations[N]["Answer"]>>;
  const { refetch } = result;
  useEffect(() => {
    if (!isOn || opening.isDone) return;
    let isHere = true;
    // A read that is on its way already is joined: one opening, one line. Only when that was none of an opening it is asked once more.
    void refetch({ cancelRefetch: false }).then(({ isError }) => {
      if (isHere && !isError && !opening.isDone) void refetch();
    });
    return () => {
      isHere = false;
    };
  }, [opening, isOn, refetch]);
  // Somebody else on this page had it open before. What is stored now is on its way, and a form must not begin with what was.
  const isFromBefore =
    untold && isOn && result.data !== undefined && !result.isPlaceholderData && result.dataUpdatedAt < openedAt - young;
  return isFromBefore ? ({ ...result, data: undefined, isPending: true } as unknown as typeof result) : result;
}

/** After a save of one's own: what nobody tells us of may have been changed by it. */
export function readUntold(memory: QueryClient): void {
  void memory.invalidateQueries({
    predicate: ({ meta, queryHash }) => (meta as Meta | undefined)?.isUntold === true && !isLeft(memory, queryHash),
  });
}

/**
 * The same operation for several at once, as for each patient of a day: their answers in the order of `all`, `undefined` where there is none (yet).
 * It is for what may be missing: nobody hears of a fault.
 */
export function useApis<N extends Name>(
  name: N,
  all: readonly Inputs<N>[],
  { old }: { old: Old },
): readonly (Operations[N]["Answer"] | undefined)[] {
  return useQueries({
    queries: all.map((inputs) => ({
      queryKey: [name, inputs],
      meta: {
        operation: "as" in old ? old.as : name,
        shown: undefined,
        ...("types" in old && { types: old.types, of: old.PatNum }),
      } satisfies Meta,
      queryFn: async ({ client, queryKey, signal }: QueryFunctionContext) => {
        const before = client.getQueryData<Answer<Operations[N]["Answer"]>>(queryKey);
        const options = {
          signal,
          background: before !== undefined || ("reread" as const),
          ...(before?.etag && { ifNoneMatch: before.etag }),
        };
        const now = await (
          ask as (name: N, inputs: Inputs<N>, options: object) => Promise<Answer<Operations[N]["Answer"]>>
        )(name, inputs, options);
        return now.notModified && before ? { ...before, asOf: now.asOf } : now;
      },
    })),
    combine: answersIn,
  }) as readonly (Operations[N]["Answer"] | undefined)[];
}
/** The same list as long as the answers are the same. */
const answersIn = (all: readonly { data: unknown }[]): readonly unknown[] =>
  all.map(({ data }) => (data as Answer<unknown> | undefined)?.data);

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

/** An object with the list in it; in `getFamilyModule` the list itself. */
type Covers = readonly number[] | { PatNums: readonly number[] };

/** Whether an event makes an answer in memory old. */
function concerns({ operation, shown: told, types, of }: Meta, event: Event, data: unknown): boolean {
  // Most answers say themselves whose they are.
  const covers = (data as Partial<Answer<{ Covers?: Covers }>> | undefined)?.data?.Covers;
  const patients = covers && ("PatNums" in covers ? covers.PatNums : covers);
  const shown = patients ? { PatNums: patients, ...told } : told;
  // Something changed that no other event names: of these families, or anything at all.
  if (event.Type === "system.changes_unknown") {
    const families = event.Types;
    if (!families) return true;
    const own = types ?? (operation === "searchPatients" ? ["patient.*"] : changesOf(operation));
    return own.some((type) => families.some((family) => overlap(type, family)));
  }
  if (types) {
    const isOther = of !== undefined && typeof event.PatNum === "number" && event.PatNum !== of;
    return !isOther && types.some((type) => overlap(type, event.Type));
  }
  return operation !== undefined && (makesOld(operation, event, shown) || isOwnPatient(operation, shown, event));
}

/** Said by name. Anything else may be in an answer or not, whatever its number. */
const isNamed = (event: Event): boolean => event.Type !== "system.changes_unknown";
const isOld = (meta: unknown, event: Event, data: unknown, series: string | null): boolean =>
  meta !== undefined && concerns(meta as Meta, event, data) && !(isNamed(event) && isIn(data, event, series));

const changesOf = (operation: Name | undefined): readonly string[] =>
  operation ? (tables()?.CHANGED_BY[operation] ?? []).flatMap(({ Types }) => Types) : [];

/** The stream begins. What was read before may be older than the first change that it tells. */
export function takePosition(memory: QueryClient, { Series, EventNum }: { Series: string; EventNum: number }): void {
  heard.set(memory, { series: Series, events: [] });
  void memory.invalidateQueries({
    predicate: ({ meta, state }) =>
      meta !== undefined && state.dataUpdatedAt > 0 && (numberOf(state.data, Series) ?? -1) < EventNum,
  });
}

/** What one is deleting oneself: nobody reads that again only to hear that it is gone. Numbers are never given twice, so it stays so. */
const leaving = new WeakMap<QueryClient, Set<string>>();
const isLeft = (memory: QueryClient, queryHash: string): boolean => leaving.get(memory)?.has(queryHash) ?? false;
/** `is: false`: it wasn't deleted after all. */
export function leave(memory: QueryClient, queryKey: readonly unknown[], is = true): void {
  const all = leaving.get(memory) ?? new Set();
  leaving.set(memory, all);
  if (is) all.add(hashKey(queryKey));
  else {
    all.delete(hashKey(queryKey));
    // It is still there, and somebody else may have changed it while nobody read it.
    if (memory.getQueryState(queryKey)?.isInvalidated) readAgain(memory, queryKey);
  }
}

/** Whether what shows is newer than that: then a save that took long doesn't bring back what was before. */
export function isNewer(memory: QueryClient, queryKey: QueryKey, asOf: string | undefined): boolean {
  const series = asOf?.slice(0, asOf.lastIndexOf(".")) ?? null;
  const [has, other] = [memory.getQueryData(queryKey), { asOf }].map((data) => numberOf(data, series));
  return has != null && other != null && has > other;
}

/** Something has changed: what it touches is old at once, and read again together with what else changes in the same moment. */
export function takeChange(memory: QueryClient, event: Event): void {
  const { series, events } = heardBy(memory);
  const at = Date.now();
  heard.set(memory, { series, events: [...events.filter((one) => at - one.at < late), { event, at }] });
  void memory.invalidateQueries({
    predicate: ({ meta, state }) => isOld(meta, event, state.data, series),
    refetchType: "none",
  });
  readSoon(memory, { events: [event] });
}
