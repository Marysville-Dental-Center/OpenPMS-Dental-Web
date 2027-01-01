// SPDX-License-Identifier: AGPL-3.0-or-later
// What one wants to see here. Each begins with the practice's setting or the person's own; a change holds as long as one stays on the page.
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

export function useOptions() {
  const [changed, setChanged] = useState<Partial<Options>>({});
  const optionsOf = useCallback((lists: Lists): Options => ({ ...usualOptions(lists), ...changed }), [changed]);
  const setOptions = useCallback((changes: Partial<Options>) => setChanged((now) => ({ ...now, ...changes })), []);
  return { optionsOf, setOptions };
}
