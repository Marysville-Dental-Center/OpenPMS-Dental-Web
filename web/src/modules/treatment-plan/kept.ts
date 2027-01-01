// SPDX-License-Identifier: AGPL-3.0-or-later
// What somebody has chosen on this page and finds again until they sign out: with or without the maximum, the order of the rows, the columns
// and the sums. It hangs on the memory of this sign-in, so the next person begins anew. Nothing about a patient is in it.
import { type QueryClient, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import type { Arrangement } from "../../ui/grid/arrange";
import type { Boxes } from "./paper";

export interface Kept {
  /** Use Ins Max and Deduct. */
  isLimited: boolean;
  /** null: as the practice has it. */
  byTooth: boolean | null;
  /** The sums of each group and of all. */
  hasSums: boolean;
  /** What shows on the paper of a plan. */
  paper: Boxes;
  /** Which columns show, where and how wide, and which one sorts. */
  columns: Arrangement;
}

const first: Kept = { isLimited: true, byTooth: null, hasSums: true, paper: {}, columns: {} };
const memories = new WeakMap<QueryClient, Kept>();

export function useKept(): readonly [Kept, (change: Partial<Kept>) => void] {
  const memory = useQueryClient();
  const [kept, setKept] = useState<Kept>(() => memories.get(memory) ?? first);
  const keep = (change: Partial<Kept>) => {
    // An open panel keeps something too, and doesn't know what was changed beside it.
    const next = { ...(memories.get(memory) ?? first), ...change };
    memories.set(memory, next);
    setKept(next);
  };
  return [kept, keep];
}
