// SPDX-License-Identifier: AGPL-3.0-or-later
// One charge of a payment plan: what can be changed of it, what is checked before it is sent, and what goes out.
import type { Operations, Schemas } from "../../../api/types";
import type { Faults } from "../../../app/form";
import type { Blocked } from "../../../ui/Button";
import type { Day } from "../../../ui/dates";
import type { Cents } from "../../../ui/money";
import { cents, withLines } from "../words";

import { paidOn } from "./standing";

type Window = Schemas["PayPlanEditWindow"];
export type Charge = Schemas["PayPlanCharge"];

export interface ChargeFields {
  ChargeDate: Day | null;
  Principal: Cents | null;
  Interest: Cents | null;
  Note: string;
  ProvNum: number | null;
  ClinicNum: number | null;
}

export const chargeFields = (charge: Charge): ChargeFields => ({
  ChargeDate: charge.ChargeDate ?? null,
  Principal: cents(charge.Principal),
  Interest: cents(charge.Interest),
  Note: withLines(charge.Note ?? ""),
  ProvNum: charge.ProvNum || null,
  ClinicNum: charge.ClinicNum || null,
});

/** What of it can't be changed, and why. `mayChangeDate`: what the permission PayPlanChargeDateEdit says. */
export function chargeHolds(
  { PayPlan, Type, Splits, Standing }: Pick<Window, "PayPlan" | "Type" | "Splits" | "Standing">,
  charge: Charge,
  mayChangeDate: Blocked,
) {
  const isDynamic = Type === "Dynamic";
  const hasRate = (PayPlan?.APR ?? 0) !== 0;
  const isPaid = Standing
    ? paidOn(Standing, charge).isWhole
    : Splits.some((one) => one.PayPlanChargeNum && one.PayPlanChargeNum === charge.PayPlanChargeNum);
  return {
    whole: isPaid
      ? "Charges with payments attached cannot be edited."
      : charge.IsDownPayment
        ? "Down payment charges cannot be altered."
        : undefined,
    date: hasRate && Boolean(mayChangeDate.needs || mayChangeDate.why),
    principal: hasRate && !isDynamic,
    interest: !isDynamic,
    provider: !isDynamic,
    /** Only what an adjustment takes off the plan is below zero, and it has no interest. */
    isBelowZero: (charge.Principal ?? 0) < 0,
  };
}

export function chargeFaults(mine: ChargeFields, charge: Charge): Faults<ChargeFields> {
  const isAdjustment = charge.LinkType === "Adjustment" && (charge.Principal ?? 0) >= 0;
  return {
    ChargeDate: mine.ChargeDate ? null : "Enter the date.",
    Principal:
      isAdjustment && (mine.Principal ?? 0) < 0 ? "Payment plan adjustments cannot have negative principal." : null,
    Note: /down payment/i.test(mine.Note) ? "The phrase 'Down Payment' cannot be used in the notes." : null,
  };
}

/** Another day than before, on which a charge is still to come: that one would not be made then. */
export const isOnComingDay = (day: Day | null, charge: Charge, { Projected }: Pick<Window, "Projected">): boolean =>
  day !== null && day !== charge.ChargeDate && Projected.some((one) => one !== charge && one.ChargeDate === day);

export const chargeBody = (fields: Partial<ChargeFields>): Operations["updatePayPlanCharge"]["Body"] => ({
  ...(fields.ChargeDate !== undefined && { ChargeDate: fields.ChargeDate }),
  ...(fields.Principal !== undefined && { Principal: (fields.Principal ?? 0) / 100 }),
  ...(fields.Interest !== undefined && { Interest: (fields.Interest ?? 0) / 100 }),
  ...(fields.Note !== undefined && { Note: fields.Note }),
  ...(fields.ProvNum !== undefined && { ProvNum: fields.ProvNum }),
  ...(fields.ClinicNum !== undefined && { ClinicNum: fields.ClinicNum }),
});

/** The next one that the plan would make, or nothing when it has made them all. */
export const nextCharge = ({ Projected }: Pick<Window, "Projected">): Charge | undefined =>
  Projected.toSorted((one, other) => ((one.ChargeDate ?? "") < (other.ChargeDate ?? "") ? -1 : 1))[0];

export const nextBody = (mine: ChargeFields): Operations["issueNextPayPlanCharge"]["Body"] => ({
  ChargeDate: mine.ChargeDate ?? "",
  Principal: (mine.Principal ?? 0) / 100,
  Interest: (mine.Interest ?? 0) / 100,
  Note: mine.Note,
  ProvNum: mine.ProvNum ?? 0,
  ClinicNum: mine.ClinicNum ?? 0,
});

type Stayed = Schemas["PayPlanChargesDeleted"]["NotDeleted"];

/** Of those that stayed, what is paid only in part: that goes with an answer. An older server doesn't say how much is paid. */
export function partlyPaid(
  stayed: Stayed,
  charges: readonly { PayPlanChargeNum: number; due?: Cents }[],
): { numbers: readonly number[]; paid: Cents } {
  const open = stayed.flatMap(({ PayPlanChargeNum, Covered }) => {
    const due = charges.find((one) => one.PayPlanChargeNum === PayPlanChargeNum)?.due;
    const paid = cents(Covered);
    return Covered !== undefined && due !== undefined && paid < due ? [{ PayPlanChargeNum, paid }] : [];
  });
  return {
    numbers: open.map((one) => one.PayPlanChargeNum),
    paid: open.reduce((all, one) => all + one.paid, 0),
  };
}

/** What is said of those that stayed. */
export function notDeletedText(stayed: Stayed): string {
  const of = (Reason: Stayed[number]["Reason"]) => stayed.some((one) => one.Reason === Reason);
  const kinds = [
    ...(of("DownPayment") ? ["down payment charges"] : []),
    ...(of("Credit") ? ["credits of the plan"] : []),
    ...(of("HasPayments") || stayed.length === 0 ? ["charges with payments attached"] : []),
  ];
  return `Cannot delete ${kinds.join(", or ")}.`;
}
