// SPDX-License-Identifier: AGPL-3.0-or-later
// Plans with a fixed schedule: insurance payment plans, and the patient plans of earlier years. Here the page works out the schedule, as the API
// takes every charge as it is sent. It is the arithmetic of Create Schedule, to the cent.
import type { Schemas } from "../../../api/types";
import type { Day } from "../../../ui/dates";
import { type Cents, toDollars } from "../../../ui/money";
import { cents, withLines } from "../words";
import { type Credit, creditsOf } from "./credits";
import { periodDay } from "./terms";

type Window = Schemas["PayPlanEditWindow"];
type Frequency = Schemas["PayPlanFrequency"];
type Save = Schemas["PayPlanStaticSave"];
type Stored = Schemas["PayPlanCharge"];

const schedules: Readonly<Record<Frequency, NonNullable<Save["PaySchedule"]>>> = {
  Weekly: "Weekly",
  EveryOtherWeek: "BiWeekly",
  OrdinalWeekday: "MonthlyDayOfWeek",
  Monthly: "Monthly",
  Quarterly: "Quarterly",
};
const frequencyOf = (schedule: string | undefined): Frequency =>
  (Object.keys(schedules) as Frequency[]).find((one) => schedules[one] === schedule) ?? "Monthly";
const perYear: Readonly<Record<Frequency, number>> = {
  Weekly: 52,
  EveryOtherWeek: 26,
  OrdinalWeekday: 12,
  Monthly: 12,
  Quarterly: 4,
};

/** What a schedule is made from. */
export interface FixedTerms {
  total: Cents;
  firstDay: Day;
  downPayment: Cents;
  APR: number;
  interestFrom: Day | null;
  /** No interest for the first so many payments. Create Schedule makes the day of it. */
  interestDelay?: number;
  /** One of the two. */
  count: number;
  payment: Cents;
  frequency: Frequency;
}

/** With the day from which interest counts, where the number of payments before it was typed. */
export const withStart = ({ interestDelay = 0, ...terms }: FixedTerms): FixedTerms =>
  interestDelay > 0 && terms.APR > 0
    ? { ...terms, interestFrom: periodDay(terms.firstDay, interestDelay, terms.frequency) }
    : terms;

/** A charge as it will be saved. */
export interface Draft {
  /** Its PayPlanChargeNum. One that isn't stored yet has a number below 0, which is not sent. */
  num: number;
  day: Day;
  principal: Cents;
  interest: Cents;
  Note: string;
  isDownPayment: boolean;
  /** Of an old plan, whose charges had one. */
  ProcNum?: number;
}

/** A number for a new one among these. */
export const nextNum = (charges: readonly Draft[]): number => Math.min(0, ...charges.map((one) => one.num)) - 1;

/** Everything that somebody can change. */
export interface Fixed {
  day: Day | null;
  InsSubNum: number;
  PlanNum: number;
  Guarantor: number;
  PlanCategory: number;
  ProvNum: number;
  ClinicNum: number;
  /** Tx Completed Amt, of an insurance plan. */
  completed: Cents;
  Note: string;
  terms: FixedTerms;
  /** Those with which the charges were made: only they are saved. */
  made: FixedTerms;
  charges: readonly Draft[];
  /** Of a patient plan: what it is for. */
  credits: readonly Credit[];
  /** Negative adjustments that go to the account with the save, each above 0 here. */
  adjustments: readonly Cents[];
  SheetDefNum: number;
  /** Made anew or cleared: charges with a payment may go. */
  isNewSchedule: boolean;
}

/** To the even cent at a half, as the Windows app rounds. */
export function rounded(amount: number): Cents {
  const scaled = amount * 100;
  const below = Math.floor(scaled);
  const rest = scaled - below;
  if (rest !== 0.5) return Math.round(scaled);
  return below % 2 === 0 ? below : below + 1;
}

export const rateOf = ({ APR, frequency }: FixedTerms): number => (APR === 0 ? 0 : APR / 100 / perYear[frequency]);

/** The amount of each payment: as typed, or from their number, rounded up so that the last one is the smaller. */
export function periodPayment(terms: FixedTerms): Cents {
  if (terms.count === 0) return terms.payment;
  const principal = toDollars(terms.total) - toDollars(terms.downPayment);
  const rate = rateOf(terms);
  const exact = terms.APR === 0 ? principal / terms.count : (principal * rate) / (1 - (1 + rate) ** -terms.count);
  return Math.ceil(exact * 100);
}

const mostCharges = 2000;

/** The charges, or null when the interest of a payment is more than the payment. `today`: the day of the down payment. */
export function scheduleOf(terms: FixedTerms, today: Day): readonly Draft[] | null {
  const charges: Draft[] = [];
  const add = (more: Pick<Draft, "day" | "principal"> & Partial<Draft>) =>
    charges.push({ num: -1 - charges.length, interest: 0, Note: "", isDownPayment: false, ...more });
  if (terms.downPayment !== 0)
    add({ day: today, principal: terms.downPayment, Note: "Down payment", isDownPayment: true });
  const payment = periodPayment(terms);
  const rate = rateOf(terms);
  let left = terms.total - terms.downPayment;
  let before = left;
  for (let count = 0; left > 0 && count < mostCharges; count++) {
    if (left > before) return null;
    before = left;
    const day = periodDay(terms.firstDay, count, terms.frequency);
    const interest = !terms.interestFrom || day >= terms.interestFrom ? rounded(toDollars(left) * rate) : 0;
    const isLast = (terms.count > 0 && count === terms.count - 1) || left + interest <= payment;
    const principal = isLast ? left : payment - interest;
    left -= principal;
    add({ day, principal, interest });
  }
  return left > before ? null : charges;
}

/** What is wrong with the terms before a schedule is made. */
export function scheduleFault(
  { total, count, payment, downPayment }: FixedTerms,
  hasCount: boolean,
): string | undefined {
  if (total === 0) return "Please enter an amount first.";
  if (!hasCount && payment === 0) return "Please enter a term or payment amount first.";
  if (hasCount && count < 1) return "Term cannot be less than 1.";
  return total < downPayment ? "Down payment must be less than or equal to total amount." : undefined;
}

const sum = (charges: readonly Draft[], name: "principal" | "interest") =>
  charges.reduce((total, one) => total + one[name], 0);
/** Total Amount, once there are charges: what they come to, less what was taken off. */
export const principalOfCharges = (charges: readonly Draft[]): Cents => sum(charges, "principal");
export const costOf = (charges: readonly Draft[]): Cents => sum(charges, "principal") + sum(charges, "interest");

/** The first day that counts as the plan's: not that of the down payment, unless there is nothing else. */
export function firstDayOf(charges: readonly Draft[]): Day | undefined {
  const some = charges.length > 1 ? charges.filter((one) => !one.isDownPayment) : charges;
  return some.map((one) => one.day).toSorted()[0];
}

const draftOf = (one: Stored): Draft => ({
  num: one.PayPlanChargeNum ?? 0,
  day: one.ChargeDate ?? "",
  principal: cents(one.Principal),
  interest: cents(one.Interest),
  Note: withLines(one.Note ?? ""),
  isDownPayment: one.IsDownPayment ?? false,
  ...(one.ProcNum && { ProcNum: one.ProcNum }),
});

/** What the form begins with: the stored plan, or a new insurance plan. `total`: what the patient owes now. */
export function fixedOf(window: Window, { today, total }: { today: Day; total: Cents }): Fixed {
  const { PayPlan: plan, Charges, InsurancePlan } = window;
  const debits = Charges.filter((one) => one.ChargeType !== "Credit");
  const charges = debits.map(draftOf);
  const terms: FixedTerms = {
    total: charges.length > 0 ? principalOfCharges(charges) : plan ? 0 : total,
    firstDay: firstDayOf(charges) ?? periodDay(today, 1, "Monthly"),
    downPayment: cents(plan?.DownPayment),
    APR: plan?.APR ?? 0,
    interestFrom: plan?.DateInterestStart ?? null,
    count: plan?.NumberOfPayments ?? 0,
    payment: plan?.NumberOfPayments ? 0 : cents(plan?.PayAmt),
    frequency: frequencyOf(plan?.PaySchedule),
  };
  return {
    day: plan ? (plan.PayPlanDate ?? null) : today,
    InsSubNum: plan?.InsSubNum ?? InsurancePlan?.InsSubNum ?? 0,
    PlanNum: plan?.PlanNum ?? InsurancePlan?.PlanNum ?? 0,
    Guarantor: plan?.Guarantor ?? 0,
    PlanCategory: plan?.PlanCategory ?? 0,
    ProvNum: debits[0]?.ProvNum ?? window.ProvNum ?? 0,
    ClinicNum: debits.length > 0 ? (debits[0]?.ClinicNum ?? 0) : plan ? 0 : (window.ClinicNum ?? 0),
    completed: cents(plan?.CompletedAmt),
    Note: withLines(plan?.Note ?? ""),
    terms,
    made: terms,
    charges,
    credits: window.Type === "Patient" ? creditsOf(window) : [],
    adjustments: [],
    SheetDefNum: plan?.SheetDefNum ?? 0,
    isNewSchedule: false,
  };
}

const isSame = (one: FixedTerms, other: FixedTerms) =>
  (Object.keys(one) as (keyof FixedTerms)[]).every((name) => one[name] === other[name]);
/** Terms were typed that no schedule was made with. */
export const hasOpenTerms = ({ terms, made }: Fixed): boolean => !isSame(withStart(terms), made);

/** What keeps a plan from being saved. */
export function fixedFault(
  mine: Fixed,
  { isInsurance, today, mayBeLater }: { isInsurance: boolean; today: Day; mayBeLater: boolean },
): string | undefined {
  if (!mine.day) return "Please fix data entry errors first.";
  if (hasOpenTerms(mine)) return "The terms were changed. Create the schedule with them first, or put them back.";
  if (!mine.ProvNum) return "A provider must be selected first.";
  if (mine.day > today && !mayBeLater) return "Payment plan date cannot be set for the future.";
  return isInsurance && !mine.PlanNum ? "An insurance plan must be selected." : undefined;
}

/** What a save sends: the whole plan with every charge and credit that it has then. */
export function fixedBody(window: Window, mine: Fixed): Save {
  const { PayPlan: plan, PatNum, Charges, Type } = window;
  const isInsurance = Type !== "Patient";
  const stored = new Map(Charges.map((one) => [one.PayPlanChargeNum, one]));
  const { made } = mine;
  // An older plan can have both, a number of payments and an amount: only a schedule that is made anew leaves one of them. The amount is a term on the
  // plan's paper, and its signature holds only with it.
  const isMade = !plan || (mine.isNewSchedule && mine.charges.length > 0);
  const PayAmt = made.count > 0 ? 0 : toDollars(made.payment);
  return {
    ...(plan?.PayPlanNum && { PayPlanNum: plan.PayPlanNum }),
    PatNum: plan?.PatNum ?? PatNum,
    Guarantor: isInsurance ? 0 : mine.Guarantor,
    ...(isInsurance && { PlanNum: mine.PlanNum, InsSubNum: mine.InsSubNum, CompletedAmt: toDollars(mine.completed) }),
    PayPlanDate: mine.day,
    ProvNum: mine.ProvNum,
    ClinicNum: mine.ClinicNum,
    APR: made.APR,
    PaySchedule: schedules[made.frequency],
    NumberOfPayments: made.count,
    PayAmt: isMade ? PayAmt : (plan.PayAmt ?? 0),
    DownPayment: toDollars(made.downPayment),
    DateInterestStart: made.interestFrom,
    Note: mine.Note,
    PlanCategory: mine.PlanCategory,
    SheetDefNum: mine.SheetDefNum,
    Charges: [
      ...mine.charges.map((one) => ({
        ...(one.num > 0 && { PayPlanChargeNum: one.num }),
        ChargeType: "Debit" as const,
        ChargeDate: one.day,
        Principal: toDollars(one.principal),
        Interest: toDollars(one.interest),
        // The note of a down payment is the API's.
        ...(one.isDownPayment ? { IsDownPayment: true } : { Note: one.Note }),
        ...(one.ProcNum && { ProcNum: one.ProcNum }),
      })),
      // An insurance plan has one, which is the API's.
      ...(isInsurance ? [] : mine.credits).map((one) => {
        const before = stored.get(one.num);
        return {
          ...(one.num > 0 && { PayPlanChargeNum: one.num }),
          ChargeType: "Credit" as const,
          ChargeDate: one.day,
          Principal: toDollars(one.amount),
          Interest: before?.Interest ?? 0,
          // With its own ends of lines, where nobody has changed it.
          Note: before && withLines(before.Note ?? "") === one.Note ? (before.Note ?? "") : one.Note,
          ProcNum: one.ProcNum || null,
        };
      }),
    ],
    ...(mine.adjustments.length > 0 && { Adjustments: mine.adjustments.map((one) => ({ AdjAmt: -toDollars(one) })) }),
    ...(mine.isNewSchedule && { IsNewSchedule: true }),
  };
}

/** The note says with which terms the schedule was made, as in the Windows app. `before`: as it was when the plan was opened. */
export const noteWith = (
  before: string,
  {
    today,
    day,
    total,
    APR,
    cost,
    adjustment,
  }: Record<"today" | "day" | "total" | "APR" | "cost", string> & { adjustment?: string | undefined },
): string =>
  `${before}${today} - Date of Agreement: ${day}, Total Amount: ${total}, APR: ${APR}, Total Cost of Loan: ${cost}${adjustment ? `, Adjustment: ${adjustment}` : ""}`;
/** Something taken off the schedule. A charge that is paid ahead but for a part of its interest has less than no principal too, and that interest. */
export const isAdjustment = ({ principal, interest }: Draft): boolean => principal < 0 && interest === 0;
/** What was taken off the schedule, 0 or below. */
export const takenOff = (charges: readonly Draft[]): Cents => sum(charges.filter(isAdjustment), "principal");

/** The plan as it would be with these charges, for the list that shows them. */
export const shownWith = (window: Window, { charges }: Fixed): Window => ({
  ...window,
  Projected: [],
  Charges: charges.map((one) => ({
    PayPlanChargeNum: one.num,
    ChargeDate: one.day,
    Principal: toDollars(one.principal),
    Interest: toDollars(one.interest),
    Note: one.Note,
    ChargeType: "Debit",
    IsDownPayment: one.isDownPayment,
  })),
});
