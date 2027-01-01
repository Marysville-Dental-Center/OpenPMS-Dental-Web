// SPDX-License-Identifier: AGPL-3.0-or-later
// Insurance plans whose fee schedule or type may need a change (FormFeesForIns.cs).
import type { Operations, Schemas } from "../../../api/types";
import type { FeeSched, Type } from "./sched";

export type Plan = Schemas["InsPlanShown"];
export type PlanType = "" | "p" | "f" | "c";

export interface Sought {
  type: Type;
  carrier: string;
  carrierNot: string;
  /** 0: no matter which. */
  withSched: number;
  withoutSched: number;
  /** Null: no matter which. */
  planType: PlanType | null;
}

/** Those that the window offers to look for and to change to. */
export const planTypes: readonly { value: PlanType; text: string }[] = [
  { value: "p", text: "PPO Percentage" },
  { value: "", text: "Category Percentage" },
];

type Query = NonNullable<Operations["listInsPlansShown"]["Query"]>;
export const queryOf = (sought: Sought, Offset: number): Query => ({
  FeeSchedType: sought.type,
  ...(sought.carrier.trim() && { CarrierName: sought.carrier.trim() }),
  ...(sought.carrierNot.trim() && { CarrierNameNot: sought.carrierNot.trim() }),
  ...(sought.withSched && { FeeSchedNum: sought.withSched }),
  ...(sought.withoutSched && { FeeSchedNumNot: sought.withoutSched }),
  ...(sought.planType !== null && {
    PlanType: sought.planType === "p" ? ("PpoPercentage" as const) : ("CategoryPercentage" as const),
  }),
  Limit: 1000,
  ...(Offset > 0 && { Offset }),
});

/** Which of a plan's schedules the type is about. */
export const schedOf = (plan: Plan, type: Type): number =>
  ({
    Normal: plan.FeeSched,
    CoPay: plan.CopayFeeSched,
    FixedBenefit: plan.CopayFeeSched,
    OutNetwork: plan.AllowedFeeSched,
    ManualBlueBook: plan.ManualFeeSchedNum,
  })[type] ?? 0;

const isFixed = (key: number, scheds: readonly FeeSched[]) =>
  scheds.some((one) => one.FeeSchedNum === key && one.FeeSchedType === "FixedBenefit");

export const typeText = (plan: Plan, scheds: readonly FeeSched[]): string =>
  plan.PlanType === "p"
    ? isFixed(plan.CopayFeeSched ?? 0, scheds)
      ? "FixedBenefitPPO"
      : "PPO"
    : plan.PlanType === "f"
      ? "FlatCopay"
      : plan.PlanType === "c"
        ? "Capitation"
        : "Cat%";

/** A copay schedule and a fixed benefit one stand in the same place of a plan: only that of the type is named. */
export function schedText(plan: Plan, type: Type, scheds: readonly FeeSched[]): string {
  const key = schedOf(plan, type);
  const fixed = isFixed(key, scheds);
  if ((type === "CoPay" && fixed) || (type === "FixedBenefit" && !fixed)) return "";
  return scheds.find(({ FeeSchedNum }) => FeeSchedNum === key)?.Description ?? "";
}

export const toChange = (plans: readonly Plan[], type: Type, sched: number): readonly Plan[] =>
  plans.filter((plan) => schedOf(plan, type) !== sched);

/** `plans`: those that will change. */
export function schedFault(
  plans: readonly Plan[],
  type: Type,
  { scheds, hasBlueBook }: { scheds: readonly FeeSched[]; hasBlueBook: boolean },
): string | null {
  const fixed = (plan: Plan) => plan.PlanType === "p" && isFixed(schedOf(plan, type), scheds);
  if (type === "FixedBenefit" && !plans.every(fixed))
    return "Cannot change FixedBenefit fee schedules for plans that aren't Fixed Benefit PPO Plans.";
  if (type === "CoPay" && plans.some(fixed)) return "Cannot assign CoPay fee schedules to Fixed Benefit PPO plans.";
  if (type === "ManualBlueBook" && !hasBlueBook)
    return "Cannot change Manual Blue Book fee schedules while the Blue Book feature is turned off.";
  return plans.length === 0 ? "The selected plans already have this fee schedule." : null;
}

/** Plans for which the Blue Book goes off with the first schedule, or can go on without one. Null: nothing to ask. */
export function blueBookOf(plans: readonly Plan[], type: Type, sched: number): { isOn: boolean; count: number } | null {
  const some = plans.filter(
    (plan) => plan.PlanType === "" && plan.IsBlueBookEnabled === sched > 0 && (schedOf(plan, type) === 0) === sched > 0,
  );
  return some.length > 0 ? { isOn: sched === 0, count: some.length } : null;
}
