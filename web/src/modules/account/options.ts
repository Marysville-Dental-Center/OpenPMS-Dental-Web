// SPDX-License-Identifier: AGPL-3.0-or-later
// What one wants to see here. Each begins with the practice's setting or the person's own; a change holds from patient to patient until they
// sign out, as it hangs on the memory of this sign-in. Nothing about a patient is in it.
import { type QueryClient, useQueryClient } from "@tanstack/react-query";
import { useCallback, useState } from "react";
import type { Operations } from "../../api/types";
import type { ListRows } from "../../app/lists";
import { useTell } from "../../app/notice";
import { troubleOf } from "../../app/problems";
import { useSave } from "../../app/saving";
import type { Lists } from "./lists";

export interface Options {
  hasBreakdown: boolean;
  showsCompletedPlans: boolean;
  ofFamily: boolean;
  ofAutomation: boolean;
  hidesInactiveCases: boolean;
  /** The account by date of service, in place of the entries. */
  isByServiceDate: boolean;
  /** There: what is still open stands at each procedure, and not only at the totals. */
  hasServiceDetails: boolean;
}

/** What is remembered for the person who chose it, and by which kind of setting. The others last until they sign out. */
const ofPerson = {
  hasBreakdown: ["AcctProcBreakdown", 0],
  hasServiceDetails: ["AcctProcBreakdown", 1],
  isByServiceDate: ["AcctProcBreakdown", 2],
  ofAutomation: ["ShowAutomatedCommlog", 0],
} as const satisfies Partial<Record<keyof Options, readonly [ListRows["UserOdPrefs"]["FkeyType"], number]>>;

type Settings = Operations["setUserOdPrefs"]["Body"]["Items"];

/** What `setUserOdPrefs` gets for these changes; nothing when none of them is kept there. */
export function settingsFor(changes: Partial<Options>): Settings {
  return Object.entries(ofPerson).flatMap(([name, [FkeyType, Fkey]]) => {
    const value = changes[name as keyof typeof ofPerson];
    return value === undefined ? [] : [{ FkeyType, Fkey, ValueString: value ? "1" : "0" }];
  });
}

export const usualOptions = (lists: Lists): Options => ({
  hasBreakdown: lists.ownChoice("AcctProcBreakdown") ?? true,
  showsCompletedPlans: lists.isOn("AccountShowCompletedPaymentPlans"),
  // On, unless the practice has turned it off.
  ofFamily: lists.text("ShowAccountFamilyCommEntries") === "" || lists.isOn("ShowAccountFamilyCommEntries"),
  ofAutomation: lists.ownChoice("ShowAutomatedCommlog") ?? true,
  hidesInactiveCases: false,
  isByServiceDate: lists.ownChoice("AcctProcBreakdown", 2) ?? false,
  hasServiceDetails: lists.ownChoice("AcctProcBreakdown", 1) ?? true,
});

const memories = new WeakMap<QueryClient, Partial<Options>>();

export function useOptions() {
  const memory = useQueryClient();
  const tell = useTell();
  const { save } = useSave("setUserOdPrefs");
  const [changed, setChanged] = useState<Partial<Options>>(() => memories.get(memory) ?? {});
  const optionsOf = useCallback((lists: Lists): Options => ({ ...usualOptions(lists), ...changed }), [changed]);
  const setOptions = useCallback(
    (changes: Partial<Options>) => {
      const next = { ...memories.get(memory), ...changes };
      memories.set(memory, next);
      setChanged(next);
      const Items = settingsFor(changes);
      if (Items.length === 0) return;
      void save({ Body: { Items } }).then((saved) => {
        // It shows as chosen all the same; only the next sign-in begins without it.
        if (!saved.ok)
          tell({ kind: "danger", text: `Your choice could not be kept. ${troubleOf(saved.error).title}.` });
      });
    },
    [memory, save, tell],
  );
  return { optionsOf, setOptions };
}
