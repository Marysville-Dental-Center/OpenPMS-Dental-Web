// SPDX-License-Identifier: AGPL-3.0-or-later
// A list of the API that is worked with as a whole: sorted, filtered and added up here. It comes in pages of a thousand, and counts only once
// all of them are there.
import { useEffect, useMemo, useState } from "react";
import { ask } from "../../api/client";
import type { Operations } from "../../api/types";
import { useApi } from "../../app/data";

type Whole = {
  [N in keyof Operations]: Operations[N] extends {
    Query?: { Offset?: number };
    Answer: { Items: readonly unknown[]; Next: string | null };
  }
    ? N
    : never;
}[keyof Operations];
type Part<N extends Whole> = Operations[N]["Answer"];
type Item<N extends Whole> = Part<N>["Items"][number];

/** More pages than any practice fills. It ends also when a server always says that there is more. */
const most = 200;

export function useAll<N extends Whole>(
  name: N,
  query: Operations[N] extends { Query?: infer Q } ? NonNullable<Q> : never,
  { isOn = true }: { isOn?: boolean } = {},
): { items: readonly Item<N>[] | null; error: unknown; refetch: () => Promise<unknown> } {
  const first = useApi(name, { Query: query } as never, { isOn });
  const newest = first.data?.data as Part<N> | undefined;
  const [rest, setRest] = useState<{ of: unknown; items: readonly Item<N>[] | null; error: unknown } | null>(null);
  useEffect(() => {
    if (!newest?.Next) return;
    const stop = new AbortController();
    const read = async () => {
      const items: Item<N>[] = [];
      let Offset = newest.Items.length;
      for (let count = 1; count < most; count++) {
        const { data } = await (ask as (name: N, inputs: object, options: object) => Promise<{ data: Part<N> }>)(
          name,
          { Query: { ...query, Offset } },
          { signal: stop.signal },
        );
        items.push(...data.Items);
        Offset += data.Items.length;
        if (!data.Next || data.Items.length === 0) break;
      }
      return items;
    };
    read().then(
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
    return rest?.of === newest && rest.items ? [...newest.Items, ...rest.items] : null;
  }, [newest, rest]);
  if (items && shown?.items !== items) setShown({ query, items });
  return {
    items: items ?? (shown?.query === query ? shown.items : null),
    error: first.error ?? (rest?.of === newest ? rest?.error : null),
    refetch: first.refetch,
  };
}
