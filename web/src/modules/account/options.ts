// SPDX-License-Identifier: AGPL-3.0-or-later
// What one wants to see here. Each begins with the practice's setting or the person's own; a change holds from patient to patient until they
// sign out, as it hangs on the memory of this sign-in. Nothing about a patient is in it.
import { type QueryClient, useQueryClient } from "@tanstack/react-query";
import { useCallback, useState } from "react";
import type { Lists } from "./lists";

export interface Options {
  hasBreakdown: boolean;
  showsCompletedPlans: boolean;
  ofFamily: boolean;
  ofAutomation: boolean;
  hidesInactiveCases: boolean;
}

export const usualOptions = (lists: Lists): Options => ({
  hasBreakdown: lists.ownChoice("AcctProcBreakdown") ?? true,
  showsCompletedPlans: lists.isOn("AccountShowCompletedPaymentPlans"),
  // On, unless the practice has turned it off.
  ofFamily: lists.text("ShowAccountFamilyCommEntries") === "" || lists.isOn("ShowAccountFamilyCommEntries"),
  ofAutomation: lists.ownChoice("ShowAutomatedCommlog") ?? true,
  hidesInactiveCases: false,
});

const memories = new WeakMap<QueryClient, Partial<Options>>();

export function useOptions() {
  const memory = useQueryClient();
  const [changed, setChanged] = useState<Partial<Options>>(() => memories.get(memory) ?? {});
  const optionsOf = useCallback((lists: Lists): Options => ({ ...usualOptions(lists), ...changed }), [changed]);
  const setOptions = useCallback(
    (changes: Partial<Options>) => {
      const next = { ...memories.get(memory), ...changes };
      memories.set(memory, next);
      setChanged(next);
    },
    [memory],
  );
  return { optionsOf, setOptions };
}
