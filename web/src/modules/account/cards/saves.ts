// SPDX-License-Identifier: AGPL-3.0-or-later
// The saves of saved cards. Each goes with the version that was read. None charges a card.
import { useQueryClient } from "@tanstack/react-query";
import { useMemo } from "react";
import type { Operations, Schemas } from "../../../api/types";
import { useSaveAsking } from "../../../app/questions";
import { screensNow, useSave } from "../../../app/saving";

export function useCardSaves() {
  const memory = useQueryClient();
  const asking = useSaveAsking();
  const { save: create } = useSave("createCreditCard", { record: "the card" });
  const { save: update } = useSave("updateCreditCard");
  const { save: remove } = useSave("deleteCreditCard");
  const { save: move } = useSave("moveCreditCard");
  const { save: order } = useSave("setCreditCardOrder");
  return useMemo(() => {
    const lists = ["listCreditCards", "getPaymentEdit", "getNewPaymentEdit"];
    const then = <Result extends { ok: boolean }>(saved: Result, names = [...lists, "getCreditCard"]): Result => {
      if (saved.ok) for (const name of names) void memory.invalidateQueries({ queryKey: [name] });
      return saved;
    };
    return {
      create: async (Body: Operations["createCreditCard"]["Body"]) =>
        then((await asking((Answers) => create({ Body: { ...Body, Answers } }))).saved),
      /** `asksCompany`: the server tells the card company the new expiration first. */
      update: async (
        CreditCardNum: number,
        Body: Schemas["SavedCardUpdate"],
        etag: string,
        { asksCompany = false } = {},
      ) => {
        const Query = asksCompany ? { Query: { AtProcessor: true } } : {};
        const { saved } = await asking((Answers) =>
          update({ Path: { CreditCardNum }, ...Query, Body: { ...Body, Answers } }, { etag }),
        );
        return then(saved);
      },
      remove: async (CreditCardNum: number, etag: string, { asksCompany = false } = {}) => {
        const Query = asksCompany ? { Query: { AtProcessor: true } } : {};
        return then(
          await remove({ Path: { CreditCardNum }, ...Query }, { etag, deletes: screensNow(memory, ["getCreditCard"]) }),
          lists,
        );
      },
      move: async (CreditCardNum: number, PatNum: number, etag: string) =>
        then(await move({ Path: { CreditCardNum }, Body: { PatNum } }, { etag })),
      /** All cards of the patient, the first one is charged first. */
      order: async (PatNum: number, CreditCardNums: number[]) =>
        then(await order({ Body: { PatNum, CreditCardNums } })),
    };
  }, [memory, asking, create, update, remove, move, order]);
}
