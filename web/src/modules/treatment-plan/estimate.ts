// SPDX-License-Identifier: AGPL-3.0-or-later
// Who is expected to pay: insurance in one column, and the cards Estimate and Benefits. All amounts are the API's; here they are only
// added up for the screen, and it is said when they don't add up.
import { type Day, shortDate } from "../../ui/dates";
import { type Cents, toCents } from "../../ui/money";
import { isSaved, type Plan, type Screen } from "./answers";
import type { Amounts, ProcedureRow } from "./rows";

// ---- Insurance as one column ------------------------------------------------------------------------------------------------------

/** What the amounts of a plan come from. null: nobody but the patient pays, so there is no column. */
export type Payer = "insurance" | "discountPlan" | null;

/**
 * A saved plan goes by its own type and not by what the patient has now. Of a current one the amounts come from insurance as soon as the
 * patient has one, whatever the plan's type says.
 */
export function payerOf(
  screen: Pick<Screen, "PatPlans" | "DiscountPlanSub">,
  plan: Pick<Plan, "TPStatus" | "TPType">,
  sum: Amounts,
  isInsuranceHidden: boolean,
): Payer {
  const hasInsurance = screen.PatPlans.length > 0;
  const hasAmounts = sum.first > 0 || sum.second > 0 || (sum.allowed ?? 0) > 0;
  const byType = plan.TPType === "Discount" ? "discountPlan" : "insurance";
  const hasPayer = hasInsurance || screen.DiscountPlanSub !== null || hasAmounts;
  const payer = !hasPayer ? null : isSaved(plan) ? byType : hasInsurance ? "insurance" : "discountPlan";
  return payer === "insurance" && isInsuranceHidden ? null : payer;
}

export interface Paid {
  /** null: it isn't billed to insurance. That is another thing than 0.00, and was the letter X in the column Allowed. */
  amount: Cents | null;
  /** From whom, where that isn't the same for all of it: one sum would hide that two are asked. */
  parts: readonly { name: string; amount: Cents }[];
}

/** What is paid for a procedure, or for a group of them, in one amount. */
export function paidFor(row: Amounts, payer: Payer): Paid {
  const amount = row.first + row.second;
  if (payer === "insurance" && row.allowed === null && amount === 0) return { amount: null, parts: [] };
  const parts = [
    { name: "Pri Ins", amount: row.first },
    { name: "Sec Ins", amount: row.second },
  ];
  return { amount, parts: payer === "insurance" && row.second !== 0 ? parts : [] };
}

// ---- The card Estimate ------------------------------------------------------------------------------------------------------------

export interface EstimateLine {
  name: string;
  /** What it is called in the Windows app, where that says more. */
  hint?: string;
  /** Less than 0 for what is taken off. */
  amount: Cents;
}

export interface Estimate {
  lines: readonly EstimateLine[];
  /** The large amount. It is the API's own and not the rest of the lines. */
  patient: Cents;
  /** As of when, and with what. */
  basis: string;
  /** Why the lines don't add up to the patient's part. Empty when they do. */
  trouble: string;
}

/** What is left of a row when everybody has paid, less what the API says that the patient pays. */
const gapOf = (row: Amounts): Cents =>
  row.fee - (row.discount - row.aboveFee) - row.first - row.second + row.tax - row.patient;

export function estimateOf(
  rows: readonly ProcedureRow[],
  sum: Amounts,
  {
    plan,
    payer,
    isLimited,
    asOf,
    today,
  }: { plan: Pick<Plan, "TPStatus" | "DateTP" | "Rows">; payer: Payer; isLimited: boolean; asOf: Day; today: Day },
): Estimate {
  const paid = sum.first + sum.second;
  const discount = sum.discount - sum.aboveFee;
  const lines: EstimateLine[] = [{ name: "Fee", amount: sum.fee }];
  // 0 - paid, as -0 would be written "-0.00".
  // What a payer is expected to pay shows also when it is nothing. Without one there may still be an amount that nobody would understand
  // if it were left out: then it shows too.
  if (payer === "discountPlan") lines.push({ name: "DPlan", hint: "Discount plan", amount: 0 - paid });
  else if (payer === "insurance" || paid !== 0)
    lines.push({ name: "Insurance", hint: "Pri Ins and Sec Ins", amount: 0 - paid });
  if (discount !== 0) lines.push({ name: "Discount", hint: "Write-offs and discounts", amount: -discount });
  if (sum.tax !== 0) lines.push({ name: "Tax Est", hint: "Estimated sales tax", amount: sum.tax });
  const off = rows.filter((row) => gapOf(row) !== 0);
  return {
    lines,
    patient: sum.patient,
    basis: basisOf(plan, payer, isLimited, asOf, today),
    trouble: troubleOf(plan, off),
  };
}

function basisOf(
  plan: Pick<Plan, "TPStatus" | "DateTP" | "Rows">,
  payer: Payer,
  isLimited: boolean,
  asOf: Day,
  today: Day,
): string {
  if (isSaved(plan)) return plan.DateTP ? `As saved on ${shortDate(plan.DateTP)}` : "As it was saved";
  const day = `As of ${asOf === today ? "today" : shortDate(asOf)}`;
  // As in the Windows app, what is on an appointment is estimated as of its day. Their rows say which.
  const count = isLimited
    ? (plan.Rows ?? []).filter((row) => row.IsByAppointment && row.EstimateDate !== asOf).length
    : 0;
  const visits =
    count === 0
      ? ""
      : count === 1
        ? ". One procedure with an appointment is as of its day"
        : `. ${count} procedures with an appointment are as of its day`;
  return (payer === "insurance" ? `${day}, ${isLimited ? "with" : "without"} maximum and deductible` : day) + visits;
}

function troubleOf(plan: Pick<Plan, "TPStatus">, off: readonly ProcedureRow[]): string {
  if (off.length === 0) return "";
  const count = off.length === 1 ? "1 procedure" : `${off.length} procedures`;
  if (isSaved(plan)) return `The amounts of ${count} don't add up. They are shown as they were saved.`;
  // The patient's part is never below 0.
  if (off.every((row) => gapOf(row) < 0 && row.patient === 0))
    return `For ${count} more is expected than the fee, so the amounts don't add up to the patient's part.`;
  return `The amounts of ${count} don't add up to the patient's part.`;
}

// ---- The card Benefits ------------------------------------------------------------------------------------------------------------

export interface BenefitShown {
  name: string;
  /** null: there is no such amount. */
  amount: Cents | null;
  /** What the amount is: what is left, or the word in its place. */
  says: "left" | "met" | "none";
  /** For a bar: how much of it is used, from 0 to 1. null: no bar. */
  used: number | null;
}
export interface BenefitCard {
  title: string;
  /** What one asks first. */
  main: readonly BenefitShown[];
  /** Everything else that the boxes of the Windows app have, in their order and words. */
  more: readonly { name: string; amount: Cents }[];
}

const cents = (amount: number | null | undefined): Cents | null => (amount == null ? null : toCents(amount));

const leftOf = (name: string, max: Cents | null, left: Cents | null): BenefitShown =>
  max === null || left === null
    ? { name, amount: null, says: "none", used: null }
    : // A maximum of 0 is used up from the start.
      { name, amount: left, says: "left", used: max > 0 ? Math.min(1, Math.max(0, 1 - left / max)) : 1 };

/** Empty for somebody without insurance and discount plan. */
export function benefitCards(
  screen: Pick<Screen, "Summary" | "DiscountPlan" | "DiscountPlanSub">,
): readonly BenefitCard[] {
  const { Summary, DiscountPlan, DiscountPlanSub } = screen;
  const there = (lines: readonly (readonly [string, Cents | null])[]) =>
    lines.flatMap(([name, amount]) => (amount === null ? [] : [{ name, amount }]));
  if (DiscountPlanSub) {
    // null: the patient doesn't have the plan on that day.
    const used = cents(Summary?.DiscountPlanUsed);
    if (used === null) return [{ title: "Discount Plan", main: [leftOf("Annual Max", null, null)], more: [] }];
    const max = DiscountPlan?.AnnualMax === -1 ? null : cents(DiscountPlan?.AnnualMax);
    return [
      {
        title: "Discount Plan",
        main: [leftOf("Annual Max", max, max === null ? null : max - used)],
        more: there([
          ["Annual Max", max],
          ["Adj Used", used],
        ]),
      },
    ];
  }
  return (Summary?.Coverages ?? []).map((coverage, at) => {
    const deductible = cents(coverage.Deductible);
    const open = cents(coverage.DeductibleRemaining);
    const isMet = deductible !== null && deductible > 0 && open === 0;
    return {
      title: at === 0 ? "Primary" : "Secondary",
      main: [
        leftOf("Annual Max", cents(coverage.AnnualMax), cents(coverage.Remaining)),
        deductible === null || open === null || deductible === 0
          ? { name: "Deductible", amount: null, says: "none", used: null }
          : { name: "Deductible", amount: open, says: isMet ? "met" : "left", used: null },
      ],
      more: there([
        ["Family Annual Max", cents(coverage.FamilyAnnualMax)],
        ["Family Deductible", cents(coverage.FamilyDeductible)],
        ["Annual Max", cents(coverage.AnnualMax)],
        ["Deductible", deductible],
        ["Ded Remaining", open],
        ["Ins Used", cents(coverage.InsUsed)],
        ["Pending", cents(coverage.PendingInsEst)],
        ["Remaining", cents(coverage.Remaining)],
      ]),
    };
  });
}
