// SPDX-License-Identifier: AGPL-3.0-or-later
// The terms of a payment plan and what is on it: what has to be put right, and what a save sends. Its charges, its interest and the amount of
// each payment are worked out by the API alone.
import type { Schemas } from "../../../api/types";
import { addDays, addMonths, type Day, parts, weekday } from "../../../ui/dates";
import { type Cents, toDollars } from "../../../ui/money";
import type { Lists } from "../lists";
import { cents } from "../words";

type Plan = Schemas["PayPlan"];
type Frequency = Schemas["PayPlanFrequency"];
type Save = Schemas["PayPlanDynamicSave"];

export const frequencies: readonly { value: Frequency; text: string }[] = [
  { value: "Weekly", text: "Weekly" },
  { value: "EveryOtherWeek", text: "Every other week" },
  { value: "OrdinalWeekday", text: "Specific day of month" },
  { value: "Monthly", text: "Monthly" },
  { value: "Quarterly", text: "Quarterly" },
];

export interface Terms {
  PayPlanDate: Day;
  DatePayPlanStart: Day;
  DateInterestStart: Day | null;
  /** "No interest for the first 3 payments": gives the day, by the first payment and how often. 0: the day is typed, or none. */
  interestDelay: number;
  APR: number;
  /** One of the two is typed: the amount of each payment, or their number. */
  payment: Cents;
  NumberOfPayments: number;
  downPayment: Cents;
  ChargeFrequency: Frequency;
  planned: "AwaitComplete" | "TreatAsComplete";
  isLocked: boolean;
  Note: string;
  PlanCategory: number;
  Guarantor: number;
  /** The paper it is printed on; 0 for the usual one. */
  SheetDefNum: number;
}

/** A procedure or an adjustment on the plan. */
export interface Item {
  LinkType: "Procedure" | "Adjustment";
  FKey: number;
  /** Of a stored one. */
  PayPlanLinkNum: number;
  /** What of it could be on the plan. */
  amount: Cents;
  /** Only so much of it; `null` for all. */
  only: Cents | null;
}

/** A new plan begins monthly, a month from now, and waits with planned work until it is done. */
export const newTerms = (today: Day, Guarantor: number): Terms => ({
  PayPlanDate: today,
  DatePayPlanStart: addMonths(today, 1),
  DateInterestStart: null,
  interestDelay: 0,
  APR: 0,
  payment: 0,
  NumberOfPayments: 0,
  downPayment: 0,
  ChargeFrequency: "Monthly",
  planned: "AwaitComplete",
  isLocked: false,
  Note: "",
  PlanCategory: 0,
  Guarantor,
  SheetDefNum: 0,
});

export const storedTerms = (plan: Plan): Terms => ({
  PayPlanDate: plan.PayPlanDate ?? "",
  DatePayPlanStart: plan.DatePayPlanStart ?? "",
  DateInterestStart: plan.DateInterestStart ?? null,
  interestDelay: 0,
  APR: plan.APR ?? 0,
  payment: cents(plan.PayAmt),
  NumberOfPayments: plan.NumberOfPayments ?? 0,
  downPayment: cents(plan.DownPayment),
  ChargeFrequency: plan.ChargeFrequency ?? "Monthly",
  planned: plan.DynamicPayPlanTPOption === "TreatAsComplete" ? "TreatAsComplete" : "AwaitComplete",
  isLocked: plan.IsLocked ?? false,
  Note: plan.Note ?? "",
  PlanCategory: plan.PlanCategory ?? 0,
  Guarantor: plan.Guarantor ?? 0,
  SheetDefNum: plan.SheetDefNum ?? 0,
});

/** The day of a payment, `count` after the first. "The third Friday" stays that; what would be a fifth is the fourth. */
export function periodDay(firstDay: Day, count: number, frequency: Frequency): Day {
  switch (frequency) {
    case "Weekly":
      return addDays(firstDay, 7 * count);
    case "EveryOtherWeek":
      return addDays(firstDay, 14 * count);
    case "Monthly":
      return addMonths(firstDay, count);
    case "Quarterly":
      return addMonths(firstDay, 3 * count);
    case "OrdinalWeekday": {
      const month = `${addMonths(firstDay, count).slice(0, 7)}-01`;
      const toFirst = (weekday(firstDay) - weekday(month) + 7) % 7;
      const which = Math.min(4, Math.ceil(parts(firstDay).day / 7));
      return addDays(month, toFirst + 7 * (which - 1));
    }
  }
}

/** From when interest counts: so many payments after the first, or the day that is typed. */
export const interestStart = ({
  interestDelay,
  DatePayPlanStart,
  DateInterestStart,
  ChargeFrequency,
}: Terms): Day | null =>
  interestDelay > 0 && DatePayPlanStart
    ? periodDay(DatePayPlanStart, interestDelay, ChargeFrequency)
    : DateInterestStart;

/** Templates: its terms in place of those that are typed. The down payment of a stored plan stays. */
export function withTemplate(terms: Terms, of: Schemas["PayPlanTemplate"], { isStored = false } = {}): Terms {
  const ChargeFrequency = of.ChargeFrequency ?? "Monthly";
  const count = of.NumberOfPayments ?? 0;
  return {
    ...terms,
    ChargeFrequency,
    APR: of.APR ?? 0,
    ...(!isStored && { downPayment: cents(of.DownPayment) }),
    ...((of.APR ?? 0) > 0 && {
      DateInterestStart: periodDay(terms.DatePayPlanStart, of.InterestDelay ?? 0, ChargeFrequency),
      interestDelay: 0,
    }),
    NumberOfPayments: count,
    payment: count > 0 ? 0 : cents(of.PayAmt),
    planned: of.DynamicPayPlanTPOption === "TreatAsComplete" ? "TreatAsComplete" : "AwaitComplete",
    Note: of.Note || terms.Note,
    SheetDefNum: of.SheetDefNum ?? 0,
  };
}
export const templateQuestion = (
  terms: Terms,
  of: Schemas["PayPlanTemplate"],
  isStored: boolean,
): string | undefined =>
  isStored && terms.downPayment !== cents(of.DownPayment)
    ? "You cannot change the downpayment. Would you like to apply everything else from the template?"
    : undefined;

/** Total Principal Amount: what is on the plan. */
export const principalOf = (items: readonly Item[]): Cents =>
  items.reduce((all, { amount, only }) => all + (only ?? amount), 0);

/** All that is wrong, as the Windows app shows it at once. */
export function termsFaults(
  terms: Terms,
  items: readonly Item[],
  lists: Lists,
  { today }: { today: Day },
): readonly string[] {
  const { payment, NumberOfPayments: count } = terms;
  const isEmpty = items.length === 0;
  const hasNothing = payment === 0 && count === 0;
  const isLater = terms.PayPlanDate > today && !lists.isOn("FutureTransDatesAllowed");
  const needsLock = terms.APR !== 0 && lists.isOn("PayPlanRequireLockForAPR") && !terms.isLocked;
  const faults = [
    (!terms.PayPlanDate || !terms.DatePayPlanStart) && "Please fix data entry errors.",
    hasNothing && (isEmpty ? "Please enter a payment amount." : "Please enter a term or payment amount first."),
    isLater && "Payment plan date cannot be set for the future.",
    payment !== 0 && count !== 0 && "Please choose either Number of Payments or Payment Amt.",
    terms.downPayment > principalOf(items) && "Down payment must be less than or equal to total amount.",
    needsLock && "Payment plans with APR must be locked. Remove the APR or check the Locked box.",
  ];
  return faults.filter((one) => one !== false);
}

/** All production is named each time, and either the amount or the number of payments. */
export function planBody(
  { PatNum, stored }: { PatNum: number; stored?: Plan | null },
  terms: Terms,
  items: readonly Item[],
): Save {
  return {
    ...(stored?.PayPlanNum && { PayPlanNum: stored.PayPlanNum }),
    PatNum: stored?.PatNum ?? PatNum,
    Guarantor: terms.Guarantor,
    PayPlanDate: terms.PayPlanDate || null,
    DatePayPlanStart: terms.DatePayPlanStart || null,
    DateInterestStart: interestStart(terms),
    ChargeFrequency: terms.ChargeFrequency,
    ...(terms.NumberOfPayments > 0
      ? { NumberOfPayments: terms.NumberOfPayments }
      : { PayAmt: toDollars(terms.payment) }),
    DownPayment: toDollars(terms.downPayment),
    APR: terms.APR,
    DynamicPayPlanTPOption: terms.planned,
    IsLocked: terms.isLocked,
    Note: terms.Note,
    PlanCategory: terms.PlanCategory,
    SheetDefNum: terms.SheetDefNum,
    Links: items.map(({ LinkType, FKey, PayPlanLinkNum, only }) => ({
      ...(PayPlanLinkNum && { PayPlanLinkNum }),
      LinkType,
      FKey,
      AmountOverride: only === null ? 0 : toDollars(only),
    })),
  };
}

export const closeQuestion =
  "Closing out this payment plan will remove interest from all future charges and make them due immediately. Do you want to continue?";
export const removeQuestion =
  "The selected item will be permanently deleted from the Payment Plan. This cannot be undone. Continue?";
export const deletePlanQuestion =
  "Delete payment plan? All debits and credits will also be deleted, and all recurring charges associated to the payment plan will stop and their settings will be cleared.";

/** What was typed as a number of payments or as a rate. Nothing is 0; `null` is no number. */
export function readCount(text: string): number | null {
  if (!text.trim()) return 0;
  return /^\d{1,4}$/.test(text.trim()) ? Number(text) : null;
}
export function readRate(text: string): number | null {
  if (!text.trim()) return 0;
  const number = /^\d{0,3}(\.\d{0,4})?%?$/.test(text.trim()) ? Number.parseFloat(text) : Number.NaN;
  return Number.isNaN(number) || number > 100 ? null : number;
}
