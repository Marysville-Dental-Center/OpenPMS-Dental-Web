// SPDX-License-Identifier: AGPL-3.0-or-later
// What the page of a payment reads: the payment with its splits and what the family owes without it, and the family's balance.
import { useState } from "react";
import type { Schemas } from "../../../api/types";
import { useApi } from "../../../app/data";
import { useAccountLists } from "../lists";

export type PaymentWindow = Schemas["PaymentEditWindow"];
export type Which = { PayNum: number } | { PatNum: number; isTransfer: boolean };

export function usePaymentWindow(which: Which, isOn: boolean) {
  const lists = useAccountLists();
  const [isSuper, setSuper] = useState(false);
  const Scope = isSuper ? "SuperFamily" : "Family";
  const isStored = "PayNum" in which;
  const PayNum = isStored ? which.PayNum : 0;
  const PatNum = isStored ? 0 : which.PatNum;
  const stored = useApi(
    "getPaymentEdit",
    { Path: { PayNum }, Query: { Scope } },
    { isOn: isOn && isStored, keepsLast: true },
  );
  const fresh = useApi(
    "getNewPaymentEdit",
    { Query: { PatNum, Scope, IsTransfer: !isStored && which.isTransfer } },
    { isOn: isOn && !isStored, keepsLast: true },
  );
  const answer = isStored ? stored : fresh;
  return {
    lists: lists.lists,
    window: answer.data?.data,
    error: answer.data ? lists.error : (answer.error ?? lists.error),
    again: () => {
      lists.refetch();
      if (answer.error) void answer.refetch();
    },
    isSuper,
    setSuper,
  };
}
