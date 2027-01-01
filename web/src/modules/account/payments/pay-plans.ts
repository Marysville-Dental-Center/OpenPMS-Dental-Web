// SPDX-License-Identifier: AGPL-3.0-or-later
// Attach to payment plan: which plans a split may go on, and choosing one.
import type { Schemas } from "../../../api/types";
import type { Cents } from "../../../ui/money";
import type { Lists } from "../lists";
import { cents, date } from "../words";
import type { Split } from "./splits";

type Plan = Schemas["AccountPayPlan"];

export interface PlanRow {
  key: number;
  PatNum: number;
  date: string;
  category: string;
  totalCost: Cents | null;
  balance: Cents | null;
  due: Cents | null;
  isActive: boolean;
}

const known = (amount: number | undefined): Cents | null => (amount === undefined ? null : cents(amount));

/** In the order of the API, by date. */
export const planRows = (plans: readonly Plan[], lists: Lists, { activeOnly = false } = {}): readonly PlanRow[] =>
  plans
    .filter((one) => one.PayPlanNum && !(activeOnly && one.IsClosed))
    .map((one) => ({
      key: one.PayPlanNum ?? 0,
      PatNum: one.PatNum,
      date: date(one.Date),
      category: lists.defName(one.PlanCategory) || "None",
      totalCost: known(one.TotalCost),
      balance: known(one.Balance),
      due: known(one.Due),
      isActive: !one.IsClosed,
    }));

// ---- Which plans ---------------------------------------------------------------------------------------------------------------------------

type Stored = Schemas["PayPlan"];

/** Money paid ahead for a plan. */
export const isPlanPrepayment = ({ UnearnedType }: Pick<Split, "UnearnedType">, lists: Lists): boolean =>
  UnearnedType !== 0 && UnearnedType === Number(lists.text("DynamicPayPlanPrepaymentUnearnedType"));

/** The plans of whom the split is for and those that its procedure or adjustment is on, by date. Never one of insurance. */
export function plansFor(
  split: Pick<Split, "UnearnedType" | "ProcNum" | "AdjNum">,
  plans: readonly Stored[],
  {
    lists,
    isPlannedWork,
    isOutside,
    family,
  }: {
    lists: Lists;
    isPlannedWork: boolean;
    /** From another family: only plans that this family pays. */
    isOutside: boolean;
    family: ReadonlySet<number>;
  },
): { plans: readonly Stored[] } | { refusal: string } {
  const isAhead = isPlanPrepayment(split, lists);
  if (!isAhead && split.UnearnedType && isPlannedWork)
    return { refusal: "Treatment planned unearned cannot be applied to payment plans." };
  if (isAhead && (split.ProcNum || split.AdjNum))
    return { refusal: "A payment plan prepayment cannot also be attached to a procedure or an adjustment." };
  const byNumber = new Map(plans.filter((one) => !one.PlanNum).map((one) => [one.PayPlanNum, one]));
  const found = [...byNumber.values()]
    .filter((one) => (!isOutside || family.has(one.Guarantor ?? 0)) && (!isAhead || one.IsDynamic))
    .toSorted(
      (one, other) =>
        (one.PayPlanDate ?? "").localeCompare(other.PayPlanDate ?? "") ||
        (one.PayPlanNum ?? 0) - (other.PayPlanNum ?? 0),
    );
  if (found.length > 0) return { plans: found };
  if (isOutside) return { refusal: "The selected patient has no payment plans with a guarantor in this family." };
  return {
    refusal: `The selected patient is not the patient or guarantor of any ${isAhead ? "patient " : ""}payment plans.`,
  };
}

/** As the list of plans shows one. What the account doesn't know of it, such as that of another family, stays empty. */
export const toChoose = (plan: Stored, known: readonly Plan[]): Plan =>
  known.find((one) => one.PayPlanNum === plan.PayPlanNum) ?? {
    Type: plan.IsDynamic ? "Dynamic" : "Patient",
    PayPlanNum: plan.PayPlanNum ?? 0,
    PatNum: plan.PatNum ?? 0,
    Date: plan.PayPlanDate ?? null,
    IsClosed: plan.IsClosed ?? false,
    ...(plan.PlanCategory && { PlanCategory: plan.PlanCategory }),
  };

/** Off the plan it is off its charge too. */
export const onPlan = (split: Split, PayPlanNum: number): Split => ({
  ...split,
  PayPlanNum,
  PayPlanChargeNum: split.PayPlanNum === PayPlanNum ? split.PayPlanChargeNum : 0,
  PayPlanDebitType: split.PayPlanNum === PayPlanNum ? split.PayPlanDebitType : "Unknown",
});
