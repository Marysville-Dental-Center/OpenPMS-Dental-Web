// SPDX-License-Identifier: AGPL-3.0-or-later
// Create New Claim: a plan and a relationship for a claim that is none of the usual ones.
import type { Schemas } from "../../../api/types";
import { date, nameLF } from "../words";
import type { OtherPlan } from "./new-claim";

type Choices = Schemas["InsPlansToChoose"];
type Plan = Choices["InsSubs"][number];

/** In the order of the Windows app. */
export const relationships: readonly Schemas["Relat"][] = [
  "Self",
  "Spouse",
  "Child",
  "Employee",
  "HandicapDep",
  "SignifOther",
  "InjuredPlaintiff",
  "LifePartner",
  "Dependent",
];

export interface PlanRow {
  key: number;
  plan: Plan;
  /** Pri, Sec, Other, Not Used. */
  use: string;
  subscriber: string;
  carrier: string;
  effective: string;
  term: string;
}

const uses = ["Pri", "Sec", "Other", "Not Used"] as const;

/** The patient's own plans; with `hasUnused` also those of the family that they don't have. */
export function planRows({ InsSubs, PatPlans }: Choices, { hasUnused }: { hasUnused: boolean }): readonly PlanRow[] {
  const place = (plan: Plan): number => {
    if (!plan.IsOfPatient) return 3;
    const Ordinal = PatPlans.find((one) => one.InsSubNum === plan.InsSubNum)?.Ordinal ?? 0;
    return Ordinal === 1 ? 0 : Ordinal === 2 ? 1 : 2;
  };
  return InsSubs.filter((plan) => hasUnused || plan.IsOfPatient)
    .map((plan) => ({ plan, at: place(plan) }))
    .toSorted((one, other) => one.at - other.at)
    .map(({ plan, at }) => ({
      key: plan.InsSubNum,
      plan,
      use: uses[at] ?? "",
      subscriber: nameLF(plan.SubscriberName ?? undefined),
      carrier: plan.CarrierName,
      effective: date(plan.DateEffective),
      term: date(plan.DateTerm),
    }));
}

export function choosePlan(
  plan: Plan | undefined,
  PatRelat: Schemas["Relat"] | undefined,
): { other: OtherPlan } | { refusal: string } {
  if (!plan) return { refusal: "Please select a plan first." };
  if (!PatRelat) return { refusal: "Please select a relationship first." };
  if (plan.IsPlanGone)
    return { refusal: "The insurance plan of this subscriber no longer exists. Please select another one." };
  return { other: { PlanNum: plan.PlanNum, InsSubNum: plan.InsSubNum, PatRelat } };
}
