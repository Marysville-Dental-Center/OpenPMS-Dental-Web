// SPDX-License-Identifier: AGPL-3.0-or-later
// Before a card is charged, or CareCredit's page is opened: what was begun for this patient at another company, or on another page or computer, and may
// still go through. The server holds back the same amount at the same company; whether a patient pays at two companies a person has to know.
import { useCallback, useRef } from "react";
import { ask as read } from "../../../api/client";
import { useAsk } from "../../../ui/Dialog";
import { wordsOf } from "../claims/FinalizePayment";
import type { Lists } from "../lists";
import { cents, currency, date } from "../words";
import { companyNames, isOpen, openApproval, type Transaction } from "./charge";

export const hasCareCredit = (lists: Lists): boolean =>
  lists.find("Programs", "ProgName", "CareCredit")?.Enabled === true;

const ofCareCredit = async (PatNum: number): Promise<readonly Transaction[]> =>
  (await read("listCardTransactions", { Query: { PatNum, Sources: ["CareCredit"], Limit: 100 } })).data.Items.filter(
    isOpen,
  );

/** What the question says of them. */
export function openText(all: readonly Transaction[]): string {
  const what = all.map(
    (one) =>
      `${companyNames[one.Source]}: ${currency(cents(one.Amount))}, begun on ${date(one.DateTimeStarted.slice(0, 10))}`,
  );
  return `For this patient there is a charge whose end isn't known yet (${what.join("; ")}). If it goes through, the patient pays that too, and its payment is entered by itself.`;
}

/** Nobody is charged on a guess. */
export const notKnown = (error: unknown): string =>
  `Nothing was charged, as it isn't known whether another charge of this patient is still open. ${wordsOf(error)}`;

export type MayCharge = (PatNum: number, by: "card" | "careCredit") => Promise<boolean | string>;

/**
 * Whether the patient may be charged now. Asked only where the practice has CareCredit, or had it: a purchase that was begun before it was switched off
 * may still go through. The card companies' own are the server's to hold back.
 */
export function useMayCharge(
  lists: Lists,
  /** `hadCareCredit`: `undefined` until it is known. `why` says then why nothing can be charged yet. */
  { hadCareCredit, why }: { hadCareCredit: boolean | undefined; why: () => string },
): MayCharge {
  const ask = useAsk();
  const isOn = hasCareCredit(lists) || hadCareCredit;
  const say = useRef(why);
  say.current = why;
  return useCallback(
    async (PatNum, by) => {
      if (isOn === undefined) return say.current();
      if (!isOn) return true;
      let open: readonly Transaction[];
      try {
        open = await ofCareCredit(PatNum);
        if (by === "careCredit") {
          const why = openApproval((await read("listOpenCardApprovals", { Query: { PatNum } })).data.Items);
          if (why) return why;
          for (const State of ["Sent", "InDoubt"] as const) {
            const { Items } = (await read("listCardTransactions", { Query: { PatNum, State, Limit: 100 } })).data;
            open = [...open, ...Items.filter(({ Source }) => Source !== "CareCredit")];
          }
        }
      } catch (error) {
        return notKnown(error);
      }
      if (open.length === 0) return true;
      return await ask({ title: "Charge it all the same?", text: openText(open), yes: "Charge", isCareful: true });
    },
    [ask, isOn],
  );
}
