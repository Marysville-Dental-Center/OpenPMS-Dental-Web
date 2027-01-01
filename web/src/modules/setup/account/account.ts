// SPDX-License-Identifier: AGPL-3.0-or-later
// Dunning messages and templates of payment plans: what they can't be saved with, and which show (FormDunningSetup.cs, FormDunningEdit.cs,
// FormPayPlanTemplateEdit.cs).
import type { Schemas } from "../../../api/types";

// ---- Dunning messages ---------------------------------------------------------------------------------------------------------------

export type Dunning = Required<Schemas["Dunning"]>;
/** As the program stores "all clinics". */
export const allClinics = -2;

export interface DunningSieve {
  BillingType: number;
  /** -1: any. */
  AgeAccount: number;
  DaysInAdvance: string;
  InsIsPending: Schemas["YN"];
  /** `null`: whichever. */
  ClinicNum: number | null;
}

export const showsDunning = (one: Dunning, sieve: DunningSieve, hasSuperFamilies: boolean): boolean =>
  (hasSuperFamilies || !one.IsSuperFamily) &&
  (sieve.BillingType === 0 || one.BillingType === sieve.BillingType) &&
  (sieve.AgeAccount === 0 || one.AgeAccount === sieve.AgeAccount) &&
  (sieve.DaysInAdvance.trim() === "" || one.DaysInAdvance === Number(sieve.DaysInAdvance)) &&
  (sieve.InsIsPending === "Unknown" || one.InsIsPending === sieve.InsIsPending) &&
  (sieve.ClinicNum === null || (one.ClinicNum ?? 0) === sieve.ClinicNum);

/** HTML needs an end for each tag; raw HTML goes out as it was written. */
export function bodyFault(body: string, type: Schemas["EmailType"]): string | null {
  if (type !== "Html" || !body) return null;
  const text = body.replaceAll("&", "&amp;").replaceAll("&amp;<", "&lt;").replaceAll("&amp;>", "&gt;");
  const read = new DOMParser().parseFromString(`<body>${text}</body>`, "application/xml");
  const isOpen = body.split("[[").length > body.split("]]").length;
  return read.querySelector("parsererror") || isOpen
    ? "The email body is not valid HTML: each tag needs its end, as in <b>text</b>. Correct it, or choose Plain Text."
    : null;
}

export interface DunningDraft {
  BillingType: number | null;
  ClinicNum: number;
  AgeAccount: number;
  InsIsPending: Schemas["YN"];
  days: string;
  DunMessage: string;
  MessageBold: string;
  EmailType: Schemas["EmailType"];
  EmailSubject: string;
  EmailBody: string;
  IsSuperFamily: boolean;
}

export function dunningFault(draft: DunningDraft): string | null {
  if (!/^\d{0,9}$/.test(draft.days.trim())) return "Days in Adv is a number.";
  if (!draft.DunMessage && !draft.MessageBold && !draft.EmailSubject && !draft.EmailBody)
    return "All messages cannot be blank.";
  return bodyFault(draft.EmailBody, draft.EmailType);
}

// ---- Templates of payment plans -----------------------------------------------------------------------------------------------------

export type Template = Required<Schemas["PayPlanTemplate"]>;
export interface TemplateDraft {
  PayPlanTemplateName: string;
  ClinicNum: number | null;
  apr: string;
  delay: string;
  amount: string;
  count: string;
  down: string;
  ChargeFrequency: Schemas["PayPlanFrequency"];
  DynamicPayPlanTPOption: Schemas["DynamicPayPlanTPOptions"];
  SheetDefNum: number | null;
  IsHidden: boolean;
}

const money = (amount: number): string => amount.toFixed(2);
export const templateDraft = (row: Partial<Template>): TemplateDraft => ({
  PayPlanTemplateName: row.PayPlanTemplateName ?? "",
  ClinicNum: row.ClinicNum ?? null,
  apr: String(row.APR ?? 0),
  delay: row.InterestDelay ? String(row.InterestDelay) : "",
  // Only one of the two counts.
  amount: row.PayAmt && !row.NumberOfPayments ? money(row.PayAmt) : "",
  count: row.NumberOfPayments ? String(row.NumberOfPayments) : "",
  down: money(row.DownPayment ?? 0),
  ChargeFrequency: row.ChargeFrequency ?? "Monthly",
  DynamicPayPlanTPOption: row.DynamicPayPlanTPOption === "TreatAsComplete" ? "TreatAsComplete" : "AwaitComplete",
  SheetDefNum: row.SheetDefNum ?? null,
  IsHidden: row.IsHidden ?? false,
});

const numberIn = (typed: string): number => Number(typed.replaceAll(",", "").trim() || 0);
const isNumberIn = (typed: string, min = 0): boolean => {
  const value = numberIn(typed);
  return typed.trim() === "" || (Number.isFinite(value) && value >= min && value <= 100_000_000);
};

export function templateFault({ PayPlanTemplateName, apr, delay, amount, count, down }: TemplateDraft): string | null {
  if (!isNumberIn(apr) || !isNumberIn(down) || !isNumberIn(amount, 0.01) || !/^\d{0,9}$/.test(`${delay}`.trim()))
    return "Please fix data entry errors first.";
  if (!/^[1-9]?\d{0,8}$/.test(count.trim()) || count.trim() === "0") return "Number of Payments is 1 or more.";
  if (!PayPlanTemplateName) return "Please enter a name first.";
  if (!amount.trim() && !count.trim()) return "Please add values to either Payment Amount or Number of Payments.";
  return amount.trim() && count.trim()
    ? "You can not have values for both Payment Amount and Number of Payments."
    : null;
}

/** Without interest there is no delay of it. */
export const templateOf = ({ apr, delay, amount, count, down, ...rest }: TemplateDraft) => ({
  ...rest,
  APR: numberIn(apr),
  InterestDelay: numberIn(apr) === 0 ? 0 : numberIn(delay),
  PayAmt: numberIn(amount),
  NumberOfPayments: numberIn(count),
  DownPayment: numberIn(down),
});

export const frequencies: Readonly<Record<Schemas["PayPlanFrequency"], string>> = {
  Weekly: "Weekly",
  EveryOtherWeek: "Every other week",
  OrdinalWeekday: "Specific day of month",
  Monthly: "Monthly",
  Quarterly: "Quarterly",
};
export const handling = {
  AwaitComplete: "Await procedure completion",
  TreatAsComplete: "Procedure as complete",
} as const;
