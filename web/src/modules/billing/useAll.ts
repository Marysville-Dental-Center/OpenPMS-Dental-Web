// SPDX-License-Identifier: AGPL-3.0-or-later
// A list of the API that is worked with as a whole: sorted, filtered and added up here. It comes in pages, and counts only once all of them are
// there.
import { useCallback, useEffect, useMemo, useState } from "react";
import { ask } from "../../api/client";
import type { Operations } from "../../api/types";
import { useApi } from "../../app/data";

type Whole = {
  [N in keyof Operations]: Operations[N] extends {
    Query?: object;
    Answer: { Items: readonly unknown[]; Next: string | null };
  }
    ? N
    : never;
}[keyof Operations];
type Part<N extends Whole> = Operations[N]["Answer"];
type Item<N extends Whole> = Part<N>["Items"][number];
type QueryOf<N extends Whole> = Operations[N] extends { Query?: infer Q } ? NonNullable<Q> : never;

/** More pages than any practice fills. It ends also when a server always says that there is more. */
const most = 200;

/** All items, with those of the pages after this one. */
async function wholeOf<N extends Whole>(
  name: N,
  query: object,
  first: Part<N>,
  signal?: AbortSignal,
): Promise<readonly Item<N>[]> {
  const items: Item<N>[] = [...first.Items];
  let next: string | null = first.Next;
  for (let count = 1; next && count < most; count++) {
    // The answer itself says how its next page is asked for.
    const more: object = Object.fromEntries(new URL(next, "http://api").searchParams);
    const { data } = await (ask as (name: N, inputs: object, options: object) => Promise<{ data: Part<N> }>)(
      name,
      { Query: { ...query, ...more } },
      { ...(signal && { signal }) },
    );
    items.push(...data.Items);
    next = data.Items.length > 0 ? data.Next : null;
  }
  return items;
}

export function useAll<N extends Whole>(
  name: N,
  query: QueryOf<N>,
  { isOn = true }: { isOn?: boolean } = {},
): {
  items: readonly Item<N>[] | null;
  error: unknown;
  refetch: () => Promise<unknown>;
  /** Reads all of it anew and waits for it: for what must not be done with an old list. It throws when it can't be read. */
  reread: () => Promise<readonly Item<N>[]>;
} {
  const first = useApi(name, { Query: query } as never, { isOn });
  const newest = first.data?.data as Part<N> | undefined;
  const [rest, setRest] = useState<{ of: unknown; items: readonly Item<N>[] | null; error: unknown } | null>(null);
  useEffect(() => {
    if (!newest?.Next) return;
    const stop = new AbortController();
    wholeOf(name, query, newest, stop.signal).then(
      (items) => !stop.signal.aborted && setRest({ of: newest, items, error: null }),
      (error: unknown) => !stop.signal.aborted && setRest({ of: newest, items: null, error }),
    );
    return () => stop.abort();
  }, [name, query, newest]);
  // While the next pages of a newer answer are on their way, the last whole list stays.
  const [shown, setShown] = useState<{ query: object; items: readonly Item<N>[] } | null>(null);
  const items = useMemo(() => {
    if (!newest) return null;
    if (!newest.Next) return newest.Items;
    return rest?.of === newest ? rest.items : null;
  }, [newest, rest]);
  if (items && shown?.items !== items) setShown({ query, items });
  const { refetch } = first;
  const reread = useCallback(async () => {
    const { data, error } = await refetch();
    if (error || !data) throw error ?? new Error("No answer");
    return wholeOf(name, query, data.data as Part<N>);
  }, [name, query, refetch]);
  return {
    items: items ?? (shown?.query === query ? shown.items : null),
    error: first.error ?? (rest?.of === newest ? rest?.error : null),
    refetch,
    reread,
  };
}
