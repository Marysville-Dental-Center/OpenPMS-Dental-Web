// SPDX-License-Identifier: AGPL-3.0-or-later
// The treatment credits of a patient plan with a fixed schedule: how much of which procedure the plan is for (FormPayPlanCredits). They are saved with the
// plan. What is left of a procedure is the API's; here only the credits on the screen are taken off.
import type { Schemas } from "../../../api/types";
import { toothShown } from "../../../app/teeth";
import { addDays, type Day } from "../../../ui/dates";
import type { Cents } from "../../../ui/money";
import type { Lists } from "../lists";
import { isEnforced } from "../payments/splits";
import { cents, date, withLines } from "../words";

type Window = Schemas["PayPlanEditWindow"];
type Charge = Schemas["AccountCharge"];

export interface Credit {
  /** Its PayPlanChargeNum. One that isn't stored yet has a number below 0. */
  num: number;
  /** null: of work that isn't done yet; it gets its day when it is. */
  day: Day | null;
  amount: Cents;
  Note: string;
  /** 0: of no procedure. */
  ProcNum: number;
}

const isDay = (day: Day | null | undefined): day is Day => Boolean(day && day < "9999");
export const creditsOf = ({ Charges }: Pick<Window, "Charges">): readonly Credit[] =>
  Charges.filter((one) => one.ChargeType === "Credit").map((one) => ({
    num: one.PayPlanChargeNum ?? 0,
    day: isDay(one.ChargeDate) ? one.ChargeDate : null,
    amount: cents(one.Principal),
    Note: withLines(one.Note ?? ""),
    ProcNum: one.ProcNum ?? 0,
  }));

const sum = (credits: readonly Credit[]): Cents => credits.reduce((all, one) => all + one.amount, 0);
/** Total Tx Amt. */
export const totalTx = sum;
/** Tx Completed Amt: what has its day. */
export const completedTx = (credits: readonly Credit[]): Cents => sum(credits.filter((one) => one.day !== null));

export interface WorkRow {
  ProcNum: number;
  /** "09/15/2026", or "Unattached" for the credits of no procedure. */
  date: string;
  provider: string;
  ProvNum: number;
  isPlanned: boolean;
  /** "EX001 · #19 Made-up filling" */
  text: string;
  fee: Cents | null;
  /** Rem Before: what is left of it without this plan. */
  before: Cents | null;
  /** Each with what is left after it. */
  credits: readonly (Credit & { left: Cents | null })[];
  /** Another plan charges it by itself, so no credit can be added. */
  isOnDynamic: boolean;
}

/**
 * Every procedure of the patient with something left, those on this plan also without; the finished ones first, the latest before the others, and what
 * is on none at the end. `isImplicit`: also what is paid only by money that is on nothing.
 */
export function workRows(
  { PatNum, PayPlan, CreditedProcedures = [] }: Pick<Window, "PatNum" | "PayPlan" | "CreditedProcedures">,
  charges: readonly Charge[],
  credits: readonly Credit[],
  lists: Lists,
  { isImplicit = false, isAttachedOnly = false } = {},
): readonly WorkRow[] {
  const PayPlanNum = PayPlan?.PayPlanNum ?? 0;
  const ordered = credits.toSorted((one, other) => (one.day ?? "9999").localeCompare(other.day ?? "9999"));
  const withRest = (ProcNum: number, before: Cents | null) => {
    let left = before;
    return ordered
      .filter((one) => one.ProcNum === ProcNum)
      .map((one) => {
        if (left !== null) left -= one.amount;
        return { ...one, left };
      });
  };
  const has = (ProcNum: number) => credits.some((one) => one.ProcNum === ProcNum);
  const rows = charges.flatMap((charge): WorkRow[] => {
    const { Type, ProcNum = 0, Procedure, OnPlans, Left, LeftAttached } = charge;
    if (Type !== "Procedure" || charge.PatNum !== PatNum || !Procedure) return [];
    const here = OnPlans.filter((one) => one.PayPlanNum === PayPlanNum);
    const left = cents(isImplicit ? LeftAttached : (Left ?? LeftAttached));
    if (left === 0 && here.length === 0 && !has(ProcNum)) return [];
    const before = left + here.reduce((all, one) => all + cents(one.Principal), 0);
    const tooth = toothShown(Procedure.ToothNum, lists.numbering);
    return [
      {
        ProcNum,
        date: date(charge.Date),
        provider: lists.provider(charge.ProvNum),
        ProvNum: charge.ProvNum ?? 0,
        isPlanned: Procedure.ProcStatus === "TP",
        text: [
          lists.code(Procedure.CodeNum)?.ProcCode,
          [tooth && `#${tooth}`, Procedure.Descript].filter(Boolean).join(" "),
        ]
          .filter(Boolean)
          .join(" · "),
        fee: cents(charge.AmountOriginal),
        before,
        credits: withRest(ProcNum, before),
        isOnDynamic: OnPlans.some((one) => one.IsDynamic),
      },
    ];
  });
  // A procedure that the answer doesn't have any more is known by the note of its credit.
  const known = new Set(rows.map((one) => one.ProcNum));
  const gone = [...new Set(credits.map((one) => one.ProcNum))]
    .filter((ProcNum) => ProcNum !== 0 && !known.has(ProcNum))
    .map(
      (ProcNum): WorkRow => ({
        ...{ ProcNum, date: "", provider: "", ProvNum: 0, fee: null, before: null, isOnDynamic: false },
        isPlanned: CreditedProcedures.find((one) => one.ProcNum === ProcNum)?.ProcStatus === "TP",
        text: credits.find((one) => one.ProcNum === ProcNum)?.Note || "Procedure",
        credits: withRest(ProcNum, null),
      }),
    );
  const all = [...rows, ...gone]
    .filter((one) => !isAttachedOnly || one.credits.length > 0)
    .toSorted((one, other) => Number(one.isPlanned) - Number(other.isPlanned) || other.ProcNum - one.ProcNum);
  const free = withRest(0, null);
  const none = { ProcNum: 0, date: "Unattached", provider: "", ProvNum: 0, text: "", fee: null, before: null };
  return free.length > 0 ? [...all, { ...none, isPlanned: false, isOnDynamic: false, credits: free }] : all;
}

const nextCredit = (credits: readonly Credit[]): number => Math.min(0, ...credits.map((one) => one.num)) - 1;
/** One of no procedure, such as for an amount that was agreed on. */
export const freeCredit = (credits: readonly Credit[], today: Day): Credit => ({
  ...{ num: nextCredit(credits), day: today, amount: 0, Note: "", ProcNum: 0 },
});
/** One more on a procedure: what is left of it, today, with the procedure's name. */
export const creditFor = (row: WorkRow, credits: readonly Credit[], today: Day): Credit => {
  const last = row.credits.at(-1);
  return {
    num: nextCredit(credits),
    day: row.isPlanned ? null : today,
    amount: Math.max(0, (last ? last.left : row.before) ?? 0),
    Note: row.text.replace(" · ", ": "),
    ProcNum: row.ProcNum,
  };
};
/** One for what is left of each. Nothing for what is paid, and for what another plan charges. */
export function creditsForAll(
  rows: readonly WorkRow[],
  credits: readonly Credit[],
  today: Day,
): { credits: readonly Credit[]; skipped: number } {
  const open = rows.filter((one) => one.ProcNum !== 0 && !one.isOnDynamic);
  let all = credits;
  for (const row of open) {
    const more = creditFor(row, all, today);
    if (more.amount > 0) all = [...all, more];
  }
  return { credits: all, skipped: rows.filter((one) => one.isOnDynamic).length };
}

const noProcedure = "All treatment credits (excluding adjustments) must have a procedure.";
/** Of one that is typed. */
export function creditFault({ amount, ProcNum }: Pick<Credit, "amount" | "ProcNum">, lists: Lists): string | undefined {
  if (amount === 0) return "Please enter a valid amount.";
  return isEnforced(lists) && ProcNum === 0 && amount > 0 ? noProcedure : undefined;
}
/** Of all, before the plan is saved; not when it is closed, and not where they come to nothing. */
export const creditsFault = (credits: readonly Credit[], lists: Lists): string | undefined =>
  isEnforced(lists) && sum(credits) !== 0 && credits.some((one) => one.ProcNum === 0 && one.amount >= 0)
    ? noProcedure
    : undefined;

/** All of a plan's credits go to its provider: work of another one is asked about. */
export const isOfOther = (rows: readonly WorkRow[], ProvNum: number): boolean =>
  rows.some((one) => one.credits.length > 0 && one.ProvNum !== 0 && one.ProvNum !== ProvNum);

/**
 * The last day that the practice's lock closes for payment plans, or null. The API holds a save by the day of the plan; by the day of a single credit it
 * is held here.
 */
export function lockedUntil(lists: Lists, today: Day, isAdmin: boolean): Day | null {
  const pref = (name: string) => lists.find("Prefs", "PrefName", name)?.ValueString;
  const isYes = (value: string | undefined) => /^(1|true)$/i.test((value ?? "").trim());
  const plans = pref("PayPlansIncludeInGlobalLock");
  if ((plans !== undefined && !isYes(plans)) || (isAdmin && !isYes(pref("SecurityLockIncludesAdmin")))) return null;
  const typed = pref("SecurityLockDate")?.trim().slice(0, 10) ?? "";
  const byDate = /^\d{4}-\d\d-\d\d$/.test(typed) && typed > "0001-01-01" ? typed : "";
  const days = Number(pref("SecurityLockDays")?.trim() || 0);
  const byDays = days > 0 ? addDays(today, -days) : "";
  return (byDate > byDays ? byDate : byDays) || null;
}
/** Work that isn't done has no day, and is never locked. */
export const lockedText = (day: Day | null, until: Day | null): string | undefined =>
  day && until && day <= until ? `Locked by Administrator: the days until ${date(until)} are closed.` : undefined;
