// SPDX-License-Identifier: AGPL-3.0-or-later
// The saves of payments: each with a key of its own and the version that was read, its questions in the API's words, and the account as it is
// afterwards. None is sent again by itself; one whose answer was lost is in doubt, and the page says so. None of them charges a card.
import { type QueryClient, useQueryClient } from "@tanstack/react-query";
import { useMemo } from "react";
import type { Operations, Schemas } from "../../../api/types";
import { useSaveAsking } from "../../../app/questions";
import { screensNow, useSave } from "../../../app/saving";
import { screensOf } from "../claims/saves";
import { planOverpayment } from "./payment-save";

/** `etag`: of the whole payment (`WholeETag`); a new one has none. */
export function usePaymentSaves() {
  const memory = useQueryClient();
  const asking = useSaveAsking();
  const { save } = useSave("savePayment", { record: "the payment" });
  const { save: remove } = useSave("deletePayment");
  const { save: check } = useSave("checkPaySimpleAchPayment");
  const { save: refund } = useSave("refundPayment", { record: "the refund" });
  return useMemo(() => {
    const options = (etag?: string | null) => ({
      ...(etag && { etag }),
      screens: screensOf(memory, "getAccountModule"),
    });
    return {
      save: async (body: Schemas["PaymentSave"], etag: string | null) => {
        const { saved } = await asking<"savePayment", "Yes" | "No" | "Principal" | "Prepayment">((all) => {
          const { plan_overpaid, ...others } = all;
          const Answers = others as Record<string, "Yes" | "No">;
          return save({ Body: { ...body, ...planOverpayment(plan_overpaid), Answers } }, options(etag));
        });
        if (saved.ok) void memory.invalidateQueries({ queryKey: ["getPaymentEdit"] });
        return saved;
      },
      /** A card transaction that was approved is asked about: it stays in its list, and is not taken back by this. */
      remove: async (PayNum: number, etag: string) =>
        (
          await asking((Answers) => {
            const isKept = Answers["card_transaction"] === "Yes";
            const inputs = { Path: { PayNum }, ...(isKept && { Query: { ConfirmedCardKept: true } }) };
            return remove(inputs, { ...options(etag), deletes: screensNow(memory, ["getPaymentEdit"]) });
          })
        ).saved,
      /** PaySimple is asked for its state; the status and a line of the note may change, and nothing else. */
      checkAch: async (PayNum: number) => {
        const checked = await check({ Path: { PayNum } }, options());
        if (checked.ok) await memory.invalidateQueries({ queryKey: ["getPaymentEdit"] });
        return checked;
      },
      refund: async (PayNum: number, body: Operations["refundPayment"]["Body"], etag: string) =>
        (await asking((Answers) => refund({ Path: { PayNum }, Body: { ...body, Answers } }, options(etag)))).saved,
    };
  }, [memory, asking, save, remove, check, refund]);
}

/** What was selected in the account goes along to the new payment, by its `chargeKey`. It is gone when the page is loaded anew. */
const kept = new WeakMap<QueryClient, { PatNum: number; first: ReadonlySet<string> }>();
export const keepChosen = (memory: QueryClient, PatNum: number, first: ReadonlySet<string>): void =>
  void kept.set(memory, { PatNum, first });
export function chosenFor(memory: QueryClient, PatNum: number): ReadonlySet<string> {
  const now = kept.get(memory);
  return now?.PatNum === PatNum ? now.first : new Set();
}
