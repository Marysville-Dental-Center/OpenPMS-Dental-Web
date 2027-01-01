// SPDX-License-Identifier: AGPL-3.0-or-later
// A list that the server gives in pages, read as a whole: for lists of settings, which are short enough for it.
import { useQuery } from "@tanstack/react-query";
import { type Answer, ask } from "../../api/client";
import type { Operations } from "../../api/types";

interface Page {
  Items: readonly unknown[];
  Next?: string | null;
}
type Whole = { [N in keyof Operations]: Operations[N]["Answer"] extends Page ? N : never }[keyof Operations];
/** All fields of a row are in an answer. */
type RowOf<N extends Whole> = Operations[N]["Answer"] extends { Items: readonly (infer Row)[] } ? Required<Row> : never;

/** It ends also when a server always says that there is more. */
const most = 100;

export function useWhole<N extends Whole>(
  name: N,
  query: Readonly<Record<string, string | number | boolean>> = {},
  { isOn = true, types = [] }: { isOn?: boolean; types?: readonly string[] } = {},
): { rows: readonly RowOf<N>[] | undefined; error: unknown; refetch: () => void } {
  const { data, error, refetch } = useQuery({
    queryKey: ["whole", name, query],
    enabled: isOn,
    // Events after which it is read again.
    meta: { types },
    queryFn: async ({ signal }) => {
      const rows: unknown[] = [];
      let Query: object = { Limit: 1000, ...query };
      for (let count = 0; count < most; count++) {
        const { data: page } = await (
          ask as unknown as (name: N, inputs: object, how: { signal: AbortSignal }) => Promise<Answer<Page>>
        )(name, { Query }, { signal });
        rows.push(...page.Items);
        if (!page.Next || page.Items.length === 0) break;
        // The answer itself says how its next page is asked for.
        Query = { ...Query, ...Object.fromEntries(new URL(page.Next, "http://api").searchParams) };
      }
      return rows as readonly RowOf<N>[];
    },
  });
  return { rows: data, error, refetch: () => void refetch() };
}
