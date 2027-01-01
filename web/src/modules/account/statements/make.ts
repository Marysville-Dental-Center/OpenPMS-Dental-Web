// SPDX-License-Identifier: AGPL-3.0-or-later
// Statement and its menu (docs/pages/account.md, 2.3): what each of them is made with. The amounts on it are the API's.
import type { Operations, Schemas } from "../../../api/types";
import { addDays, addMonths, type Day } from "../../../ui/dates";
import type { Entry } from "../entry-words";
import type { Lists } from "../lists";
import { cents } from "../words";

export type NewStatement = Schemas["StatementNew"];
export type StatementKind = "statement" | "walkout" | "email" | "receipt" | "more-options";

export interface About {
  PatNum: number;
  /** Who gets the family's statement. */
  guarantor: number;
  today: Day;
  /** The dates of the account, if there are any. */
  from?: Day | undefined;
  to?: Day | undefined;
  /** `Aging.BalTotal` of the family. */
  balance: number | undefined;
  /** The account shows its days of service. */
  isByServiceDate: boolean;
}

/** From which day the button's statement goes; without a day it has everything, or the API finds the day since when something is owed. */
function firstDay(
  { today, from, balance }: About,
  lists: Lists,
): Pick<NewStatement, "DateRangeFrom" | "IsSinceBalZero"> {
  if (from) return { DateRangeFrom: from };
  if (lists.isOn("BillingShowTransSinceBalZero") && cents(balance) > 0) return { IsSinceBalZero: true };
  const days = Number(lists.text("BillingDefaultsLastDays")) || 0;
  return { DateRangeFrom: days > 0 ? addDays(today, -days) : null };
}

export function statementBody(kind: StatementKind, about: About, lists: Lists): NewStatement {
  const { PatNum, guarantor, today, from, to, isByServiceDate } = about;
  const isIntermingled = lists.isOn("IntermingleFamilyDefault");
  const all: NewStatement = {
    PatNum,
    DateSent: today,
    IsSent: true,
    Mode_: "InPerson",
    HidePayment: false,
    SinglePatient: false,
    Intermingled: isIntermingled,
    IsReceipt: false,
    StatementType: "NotSet",
    ShowTransSinceBalZero: lists.isOn("BillingShowTransSinceBalZero"),
    DateRangeFrom: from ?? null,
    DateRangeTo: to ?? today,
    ...(isByServiceDate && { IsServiceDateView: true }),
  };
  switch (kind) {
    case "statement": {
      const { DateRangeFrom: _, ...rest } = all;
      const Intermingled = lists.isOn("BillingDefaultsIntermingle");
      return { ...rest, ...firstDay(about, lists), PatNum: guarantor, Intermingled };
    }
    case "email":
      return { ...all, PatNum: guarantor, Mode_: "Email" };
    case "more-options": {
      const { DateRangeFrom, ...rest } = all;
      // As the window saves it, whatever day the account shows from.
      const since = all.ShowTransSinceBalZero ? { IsSinceBalZero: true } : { DateRangeFrom: DateRangeFrom ?? null };
      return { ...rest, ...since, IsSent: false };
    }
    default: {
      const ofToday = { DateRangeFrom: today, DateRangeTo: today, HidePayment: true };
      return { ...all, ...ofToday, SinglePatient: !isIntermingled, IsReceipt: kind === "receipt" };
    }
  }
}

type InvoiceBody = Operations["createStatementInvoice"]["Body"];
type LimitedBody = Operations["createLimitedStatement"]["Body"];
export type Made<B> = { body: B } | { refusal: string };
/** What is made, by its operation. */
export type Making =
  | { kind: StatementKind; body: NewStatement }
  | { kind: "invoice"; body: InvoiceBody }
  | { kind: "limited"; body: LimitedBody };

/** In words that the page also clears the selection for. */
const isOf = (one: Entry, PatNum: number, day: Day): boolean => one.PatNum === PatNum && one.Date === day;
const invoiceOf = ({ Procedure, Adjustment, PayPlan }: Entry): number =>
  Procedure?.StatementNum || Adjustment?.StatementNum || PayPlan?.StatementNum || 0;
const isPlanCharge = ({ PayPlan, Charge }: Entry): boolean => Boolean(PayPlan?.PayPlanChargeNum) && Boolean(Charge);

/** An invoice of what is selected; with nothing selected, of what the patient had today and is on no invoice yet. */
export function invoiceBody(
  selected: readonly Entry[],
  shown: readonly Entry[],
  { PatNum, today, isByServiceDate }: Pick<About, "PatNum" | "today" | "isByServiceDate">,
  lists: Lists,
): Made<InvoiceBody> {
  const isItem = (one: Entry) => Boolean(one.Procedure || one.Adjustment) || isPlanCharge(one);
  const found = shown.filter((one) => isOf(one, PatNum, today) && isItem(one) && !invoiceOf(one));
  const chosen = selected.length > 0 ? selected : found;
  if (chosen.length === 0) return { refusal: "Please select procedures, adjustments or payment plan charges first." };
  if (chosen.some((one) => !one.Procedure && !one.Adjustment && !one.PayPlan))
    return { refusal: "You can only select procedures, payment plan charges or adjustments." };
  for (const one of chosen) {
    if (one.PayPlan && !isPlanCharge(one)) return { refusal: "You can only select payment plan Charges." };
    if (invoiceOf(one)) {
      const what = one.Procedure ? "procedure(s)" : one.PayPlan ? "payment plan charges(s)" : "adjustment(s)";
      return { refusal: `Selected ${what} are already attached to an invoice.` };
    }
    if (one.PatNum !== PatNum) {
      const whose = one.Procedure ? "the current patient" : "a single patient";
      return {
        refusal: `You can only select procedures, payment plan charges or adjustments for ${whose} on an invoice.`,
      };
    }
    if (one.Adjustment && (one.Date ?? "") > today && !lists.isOn("FutureTransDatesAllowed"))
      return { refusal: "Adjustments cannot be made for future dates" };
  }
  return {
    body: {
      PatNum,
      ProcNums: chosen.flatMap(({ Procedure }) => Procedure?.ProcNum ?? []),
      AdjNums: chosen.flatMap(({ Adjustment }) => Adjustment?.AdjNum ?? []),
      PayPlanChargeNums: chosen.flatMap(({ PayPlan }) => PayPlan?.PayPlanChargeNum ?? []),
      ...(isByServiceDate && { IsServiceDateView: true }),
    },
  };
}

/** Which rows of a payment plan count as money that came: a limited statement can't have them. */
function isPlanCredit({ PayPlan, Charge }: Entry, lists: Lists): boolean {
  if (!PayPlan || Charge) return false;
  const version = lists.text("PayPlansVersion");
  return version === "1" || ((version === "2" || version === "3") && Boolean(PayPlan.PayPlanChargeNum));
}

const unique = (numbers: readonly number[]): number[] => [...new Set(numbers)];

/** The entries of a limited statement, by their kind. A claim isn't among them: of insurance only payments count. */
export const itemsOf = (chosen: readonly Entry[]): Omit<LimitedBody, "PatNum"> => ({
  PatNums: unique(chosen.map(({ PatNum }) => PatNum)),
  ProcNums: unique(chosen.flatMap(({ Procedure }) => Procedure?.ProcNum ?? [])),
  AdjNums: unique(chosen.flatMap(({ Adjustment }) => Adjustment?.AdjNum ?? [])),
  PayNums: unique(chosen.flatMap(({ Payment }) => Payment?.PayNum ?? [])),
  ClaimNums: unique(chosen.flatMap(({ InsPayment }) => InsPayment?.ClaimNum ?? [])),
});

/** Limited: of what is selected, else of the patient's procedures of today. A refusal takes the selection away. */
export function limitedBody(
  selected: readonly Entry[],
  shown: readonly Entry[],
  { PatNum, guarantor, today }: Pick<About, "PatNum" | "guarantor" | "today">,
  lists: Lists,
): Made<LimitedBody> {
  const chosen = selected.length > 0 ? selected : proceduresOfToday(shown, PatNum, today);
  if (chosen.length === 0) return { refusal: "Please select procedures, adjustments, payments, or claims first." };
  if (chosen.some((one) => one.Statement || isPlanCredit(one, lists)))
    return { refusal: "You can only select procedures, adjustments, payments, or claims." };
  const items = itemsOf(chosen);
  // Of a claim alone nothing is left.
  if ([items.ProcNums, items.AdjNums, items.PayNums, items.ClaimNums].every((one) => !one?.length))
    return { refusal: "Please select procedures, adjustments, payments, or claims first." };
  const isOfProcedures = ({ InsPayment, ProcNums = [] }: Entry) =>
    !InsPayment || ProcNums.some((one) => items.ProcNums?.includes(one));
  if (!chosen.every(isOfProcedures))
    return { refusal: "You can only select claim payments for the selected procedures." };
  const [only, ...others] = items.PatNums;
  return { body: { PatNum: only !== undefined && others.length === 0 ? only : guarantor, ...items } };
}

/** What Limited begins with, and what is chosen already in Limited (Custom). */
export const proceduresOfToday = (shown: readonly Entry[], PatNum: number, today: Day): readonly Entry[] =>
  shown.filter((one) => one.Procedure && isOf(one, PatNum, today));

export type Scope = "Patient" | "Family" | "SuperFamily";
/** Whose entries show first: the head of a super family sees all of it, a guarantor the family. What is selected already always shows. */
export function scopeOf(
  { PatNum, guarantor, superHead }: { PatNum: number; guarantor: number; superHead: number | null },
  selected: readonly Entry[],
): Scope {
  if (superHead === PatNum) return "SuperFamily";
  return guarantor === PatNum || selected.some((one) => one.PatNum !== PatNum) ? "Family" : "Patient";
}
/** A month back, or the day of the oldest that is selected already. */
export const firstDayOf = (selected: readonly Entry[], today: Day): Day =>
  selected
    .flatMap(({ Date: day }) => day ?? [])
    .concat(addMonths(today, -1))
    .toSorted()[0] as Day;

/** Limited (Custom): for the patient when all is theirs, for the head of the super family when it goes beyond the family, else the guarantor. */
export function customBody(
  chosen: readonly Entry[],
  { PatNum, guarantor }: Pick<About, "PatNum" | "guarantor">,
  { family, superHead }: { family: ReadonlySet<number>; superHead?: number | undefined },
): Made<LimitedBody> {
  if (chosen.length === 0)
    return { refusal: "Please select procedures, adjustments, payments, or claim payments first." };
  const items = itemsOf(chosen);
  if (superHead && items.PatNums.some((one) => !family.has(one)))
    return { body: { PatNum: superHead, ...items, LimitedCustomFamily: "SuperFamily", SuperFamily: superHead } };
  const isOnly = (number: number) => items.PatNums.every((one) => one === number);
  return {
    body: {
      PatNum: isOnly(PatNum) ? PatNum : guarantor,
      ...items,
      // The guarantor alone counts as one patient; a member alone is still one of the family.
      LimitedCustomFamily: isOnly(guarantor) ? "Patient" : "Family",
    },
  };
}

/** The kinds of entries in Select, each with its box. */
export const transactionTypes = ["Adjustment", "Claim Payment", "Payment", "Procedure"] as const;
export type TransactionType = (typeof transactionTypes)[number];

export interface SelectFilter {
  from?: Day | undefined;
  to?: Day | undefined;
  types: ReadonlySet<TransactionType>;
  people: ReadonlySet<number>;
}
const typeOf = (one: Entry): TransactionType | undefined => {
  if (one.Procedure) return "Procedure";
  if (one.Adjustment) return "Adjustment";
  return one.Payment ? "Payment" : one.InsPayment ? "Claim Payment" : undefined;
};

/** What can be chosen in Limited (Custom). */
export const selectable = (entries: readonly Entry[], { from, to, types, people }: SelectFilter): readonly Entry[] =>
  entries.filter((one) => {
    const type = typeOf(one);
    const day = one.Date ?? "";
    return type && types.has(type) && people.has(one.PatNum) && (!from || day >= from) && (!to || day <= to);
  });
