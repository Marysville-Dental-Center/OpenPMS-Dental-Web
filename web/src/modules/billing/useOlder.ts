// SPDX-License-Identifier: AGPL-3.0-or-later
// Lists by day come with their newest part. The older parts are read when somebody asks for them, and belong to the question they came with.
import { useCallback, useRef, useState } from "react";
import { ask } from "../../api/client";
import type { Operations } from "../../api/types";

type Paged = {
  [N in keyof Operations]: Operations[N] extends {
    Query?: { ItemsBefore?: string };
    Answer: { ItemsNext: string | null };
  }
    ? N
    : never;
}[keyof Operations];
type Query<N extends Paged> = NonNullable<Operations[N]["Query"]>;
type Part<N extends Paged> = Operations[N]["Answer"];

interface Read<N extends Paged> {
  of: Part<N> | undefined;
  parts: readonly Part<N>[];
  error: unknown;
}

export function useOlder<N extends Paged>(
  name: N,
  query: Query<N>,
  newest: Part<N> | undefined,
): {
  /** The newest first, then each older one. */
  parts: readonly Part<N>[];
  hasOlder: boolean;
  isReading: boolean;
  error: unknown;
  readOlder: () => void;
} {
  const [read, setRead] = useState<Read<N>>({ of: newest, parts: [], error: null });
  const [isReading, setReading] = useState(false);
  // When the newest part was read anew, the older ones may be old as well. They are asked for again.
  const mine = read.of === newest ? read : { of: newest, parts: [], error: null };
  const now = useRef({ newest, mine });
  now.current = { newest, mine };
  const last = mine.parts.at(-1) ?? newest;
  const before = last?.ItemsNext ?? null;
  const readOlder = useCallback(async () => {
    if (before === null) return;
    const { newest: of, mine: had } = now.current;
    setReading(true);
    try {
      const { data } = await (ask as (name: N, inputs: object) => Promise<{ data: Part<N> }>)(name, {
        Query: { ...query, ItemsBefore: before },
      });
      if (now.current.newest === of) setRead({ of, parts: [...had.parts, data], error: null });
    } catch (error) {
      if (now.current.newest === of) setRead({ ...had, of, error });
    } finally {
      setReading(false);
    }
  }, [name, query, before]);
  return {
    parts: newest ? [newest, ...mine.parts] : [],
    hasOlder: before !== null,
    isReading,
    error: mine.error,
    readOlder: () => void readOlder(),
  };
}
