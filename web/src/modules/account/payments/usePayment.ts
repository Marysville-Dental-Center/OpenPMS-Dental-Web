// SPDX-License-Identifier: AGPL-3.0-or-later
// From the account to a payment: a new one for what is selected, Allocate Unearned, and the refund of one that is there.
import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import { useCallback } from "react";
import { forgetMaking } from "../claims/saves";
import type { Entry } from "../entry-words";
import { cents } from "../words";
import { keepChosen } from "./saves";
import { chargeKey } from "./splits";

type Key = Pick<Parameters<typeof chargeKey>[0], "Type" | "ProcNum" | "AdjNum" | "PayPlanChargeNum" | "PlanPart">;
const keyOf = (one: Key) => chargeKey(one as Parameters<typeof chargeKey>[0]);

/** What of it is paid first: procedures, charges of payment plans above 0, and adjustments above 0 that are on no procedure. */
export function paidFirst(entries: readonly Entry[]): ReadonlySet<string> {
  return new Set(
    entries.flatMap(({ Type, Charge, Procedure, Adjustment, ProcNums = [], PayPlan }) => {
      if (Procedure) return [keyOf({ Type: "Procedure", ProcNum: Procedure.ProcNum })];
      if (cents(Charge) <= 0) return [];
      if (Adjustment) return ProcNums.length > 0 ? [] : [keyOf({ Type: "Adjustment", AdjNum: Adjustment.AdjNum })];
      const PayPlanChargeNum = PayPlan?.PayPlanChargeNum;
      if (Type !== "PayPlanCharge" || !PayPlanChargeNum) return [];
      // A charge of a plan is owed in two parts, and the account shows it as one.
      const plan = { Type: "PayPlanCharge", PayPlanChargeNum } as const;
      return [keyOf(plan), keyOf({ ...plan, PlanPart: "Principal" }), keyOf({ ...plan, PlanPart: "Interest" })];
    }),
  );
}

export function usePayment(PatNum: number) {
  const memory = useQueryClient();
  const router = useRouter();
  const take = useCallback(
    (entries: readonly Entry[], { isAllocating = false } = {}) => {
      // What New Claim left unfinished somewhere else doesn't go on from here.
      forgetMaking(memory);
      keepChosen(memory, PatNum, paidFirst(entries));
      router.history.push(`/payments/new?patient=${PatNum}${isAllocating ? "&allocate=1" : ""}`);
    },
    [memory, router, PatNum],
  );
  const refund = useCallback(
    (entries: readonly Entry[]) => {
      const PayNum = entries.find((one) => one.Payment)?.Payment?.PayNum;
      if (PayNum) router.history.push(`/payments/${PayNum}?refund=1`);
    },
    [router],
  );
  return { take, refund };
}
