// SPDX-License-Identifier: AGPL-3.0-or-later
// What the page of a payment plan reads: the plan with its charges, those to come and its figures, or what a new one begins with.
import type { Schemas } from "../../../api/types";
import { useApi } from "../../../app/data";
import { useAccountLists } from "../lists";

export type PlanWindow = Schemas["PayPlanEditWindow"];
export type Which = { PayPlanNum: number } | { PatNum: number };

export function usePlanWindow(which: Which, isOn: boolean) {
  const lists = useAccountLists();
  const isStored = "PayPlanNum" in which;
  const PayPlanNum = isStored ? which.PayPlanNum : 0;
  const PatNum = isStored ? 0 : which.PatNum;
  const stored = useApi("getPayPlanEdit", { Path: { PayPlanNum } }, { isOn: isOn && isStored, keepsLast: true });
  const fresh = useApi("getNewPayPlanEdit", { Query: { PatNum } }, { isOn: isOn && !isStored, keepsLast: true });
  const answer = isStored ? stored : fresh;
  return {
    lists: lists.lists,
    window: answer.data?.data,
    error: answer.data ? lists.error : (answer.error ?? lists.error),
    again: () => {
      lists.refetch();
      if (answer.error) void answer.refetch();
    },
  };
}
