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
  totalCost: Cents;
  balance: Cents;
  due: Cents;
  isActive: boolean;
}

/** In the order of the API, by date. */
export const planRows = (plans: readonly Plan[], lists: Lists, { activeOnly = false } = {}): readonly PlanRow[] =>
  plans
    .filter((one) => one.PayPlanNum && !(activeOnly && one.IsClosed))
    .map((one) => ({
      key: one.PayPlanNum ?? 0,
      PatNum: one.PatNum,
      date: date(one.Date),
      category: lists.defName(one.PlanCategory) || "None",
      totalCost: cents(one.TotalCost),
      balance: cents(one.Balance),
      due: cents(one.Due),
      isActive: !one.IsClosed,
    }));

/** One plan is taken without a question; several are shown. A closed one is asked about. */
export function attach(plans: readonly Plan[]): { plan: Plan; question?: string } | "choose" | "none" {
  const [only, ...more] = plans;
  if (!only) return "none";
  return more.length > 0 ? "choose" : chosen(only);
}
export const chosen = (plan: Plan): { plan: Plan; question?: string } => ({
  plan,
  ...(plan.IsClosed && {
    question: "The selected payment plan is closed. Attach this payment split to it anyway?",
  }),
});

/** Off the plan it is off its charge too. */
export const onPlan = (split: Split, PayPlanNum: number): Split => ({
  ...split,
  PayPlanNum,
  PayPlanChargeNum: split.PayPlanNum === PayPlanNum ? split.PayPlanChargeNum : 0,
  PayPlanDebitType: split.PayPlanNum === PayPlanNum ? split.PayPlanDebitType : "Unknown",
});
