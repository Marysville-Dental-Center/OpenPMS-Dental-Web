// SPDX-License-Identifier: AGPL-3.0-or-later
// What somebody has chosen on this page and finds again until they sign out: the boxes of Show, the order of the rows, and the columns. It hangs on the
// memory of this sign-in, so the next person begins anew. Nothing about a patient is in it.
import { type QueryClient, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import type { Show } from "./boxes";
import type { PersonsColumns } from "./choices";

interface Kept {
  show: Show;
  /** null: as the practice has it. */
  byTooth: boolean | null;
  /** The columns that a person has shown, hidden or moved. */
  columns: PersonsColumns;
}

const memories = new WeakMap<QueryClient, Kept>();

/** `open` makes the boxes of the patient that is opened from those that were left. */
export function useKept(open: (before: Show | null) => Show): readonly [Kept, (change: Partial<Kept>) => void] {
  const memory = useQueryClient();
  const [kept, setKept] = useState<Kept>(() => {
    const before = memories.get(memory);
    return { show: open(before?.show ?? null), byTooth: before?.byTooth ?? null, columns: before?.columns ?? {} };
  });
  const keep = (change: Partial<Kept>) => {
    const next = { ...kept, ...change };
    memories.set(memory, next);
    setKept(next);
  };
  return [kept, keep];
}
