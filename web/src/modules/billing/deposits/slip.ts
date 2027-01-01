// SPDX-License-Identifier: AGPL-3.0-or-later
// Deposit slips: the payments that a new one can take, the sum of the chosen ones, and what is saved.
import type { Operations, Schemas } from "../../../api/types";
import type { PrintEntry } from "../../../app/paper";
import type { Day } from "../../../ui/dates";
import { type Cents, showMoney, toCents } from "../../../ui/money";

export type Slip = Schemas["DepositListData"]["Items"][number];
export type Whole = Schemas["DepositWhole"];
type FromPatient = Schemas["DepositPayment"];
type FromInsurance = Schemas["DepositClaimPayment"];

/** A payment of either kind, as its list shows it. */
export interface Row {
  num: number;
  date: Day | null;
  /** The patient's name, or the carrier's. */
  from: string;
  patNum: number | null;
  type: number;
  checkNum: string;
  bankBranch: string;
  amount: Cents;
}

/** One number for both kinds would be two payments. */
export type Kind = "patient" | "insurance";
export type Marked = Readonly<Record<Kind, ReadonlySet<number>>>;
export type Payments = Readonly<Record<Kind, readonly Row[]>>;

/** The record of a patient can be gone while the money is still there. */
const gone = (PatNum: number | null | undefined): string => (PatNum ? `No patient (${PatNum})` : "No patient");

export function paymentsOf(
  { Payments: patients, ClaimPayments, People = [] }: Pick<Whole, "Payments" | "ClaimPayments" | "People">,
  nameOf: (person: Schemas["ClaimWindowPerson"]) => string,
): Payments {
  const names = new Map(People.map((one) => [one.PatNum, nameOf(one)]));
  return {
    patient: patients.map((one: FromPatient) => ({
      num: one.PayNum,
      date: one.PayDate ?? null,
      from: names.get(one.PatNum ?? 0) || gone(one.PatNum),
      patNum: one.PatNum ?? null,
      type: one.PayType ?? 0,
      checkNum: one.CheckNum ?? "",
      bankBranch: one.BankBranch ?? "",
      amount: toCents(one.PayAmt),
    })),
    insurance: ClaimPayments.map((one: FromInsurance) => ({
      num: one.ClaimPaymentNum,
      date: one.CheckDate ?? null,
      from: one.CarrierName ?? "",
      patNum: null,
      type: one.PayType ?? 0,
      checkNum: one.CheckNum ?? "",
      bankBranch: one.BankBranch ?? "",
      amount: toCents(one.CheckAmt),
    })),
  };
}

const kinds: readonly Kind[] = ["patient", "insurance"];
const nums = (rows: readonly Row[]): number[] => rows.map(({ num }) => num);

/** All are marked at first. After Refresh those that somebody took out stay out. */
export function marksFor(now: Payments, before?: { payments: Payments; marked: Marked }): Marked {
  const marks = (kind: Kind): ReadonlySet<number> => {
    const out = new Set(
      before ? nums(before.payments[kind]).filter((num) => !before.marked[kind].has(num)) : ([] as number[]),
    );
    return new Set(nums(now[kind]).filter((num) => !out.has(num)));
  };
  return { patient: marks("patient"), insurance: marks("insurance") };
}

const chosenOf = (payments: Payments, marked: Marked, kind: Kind): Row[] =>
  payments[kind].filter(({ num }) => marked[kind].has(num));

export interface Sum {
  count: number;
  amount: Cents;
}
export function sumOf(payments: Payments, marked: Marked | null): Sum {
  const rows = kinds.flatMap((kind) => (marked ? chosenOf(payments, marked, kind) : payments[kind]));
  return { count: rows.length, amount: rows.reduce((sum, { amount }) => sum + amount, 0) };
}

/** Whether a colleague took or changed one of them since they were shown. */
export const isOther = (shown: Payments, now: Payments): boolean =>
  kinds.some((kind) => {
    const facts = (rows: readonly Row[]) => rows.map(({ num, amount }) => `${num} ${amount}`).join();
    return facts(shown[kind]) !== facts(now[kind]);
  });

/** Found by a part of the check number or of the amount, as both stand there. */
export function foundIn(rows: readonly Row[], { checkNum, amount }: { checkNum: string; amount: string }): Set<number> {
  const [check, money] = [checkNum.trim().toUpperCase(), amount.trim()];
  const fits = (row: Row): boolean =>
    (check !== "" && row.checkNum.toUpperCase().includes(check)) ||
    (money !== "" && [showMoney(row.amount), (row.amount / 100).toFixed(2)].some((text) => text.includes(money)));
  return new Set(nums(rows.filter(fits)));
}

export interface Form {
  date: Day | null;
  batch: string;
  bankAccount: string;
  memo: string;
  /** An automatic deposit account, where the practice has them. */
  autoAccount: number | null;
  /** The account of the program's own accounting, for a new one. */
  account: number | null;
}
export const formOf = ({ Deposit }: Whole): Form => ({
  date: Deposit.DateDeposit ?? null,
  batch: Deposit.Batch ?? "",
  bankAccount: Deposit.BankAccountInfo ?? "",
  memo: Deposit.Memo ?? "",
  autoAccount: Deposit.DepositAccountNum || null,
  account: null,
});

export const noPayment = "Please select at least one payment for this deposit first.";

type Body = Operations["saveDeposit"]["Body"];
const fieldsOf = ({ date, batch, bankAccount, memo, autoAccount }: Form, today: Day) => ({
  DateDeposit: date ?? today,
  BankAccountInfo: bankAccount,
  Memo: memo,
  Batch: batch,
  ...(autoAccount !== null && { DepositAccountNum: autoAccount }),
});

/** The amounts go along, so that the server sees when one was changed meanwhile. */
export const newBody = (
  form: Form,
  payments: Payments,
  marked: Marked,
  today: Day,
  Answers: Record<string, "Yes" | "No"> = {},
): Body => ({
  ...fieldsOf(form, today),
  Payments: chosenOf(payments, marked, "patient").map(({ num, amount }) => ({ PayNum: num, PayAmt: amount / 100 })),
  ClaimPayments: chosenOf(payments, marked, "insurance").map(({ num, amount }) => ({
    ClaimPaymentNum: num,
    CheckAmt: amount / 100,
  })),
  ...(form.account !== null && { AccountNum: form.account }),
  ...(Object.keys(Answers).length > 0 && { Answers }),
});
/** Of one that is there, its payments and its amount never change again. */
export const storedBody = (form: Form, { Deposit }: Whole, today: Day): Body => ({
  DepositNum: Deposit.DepositNum ?? 0,
  ...fieldsOf(form, today),
});

const refusals: Record<NonNullable<Whole["DeleteRefusal"]>, string> = {
  AccountingLocked:
    "Not allowed to delete. This deposit is attached to an accounting transaction that is in the locked time.",
  OlderThan48Hours:
    "Not allowed to delete. This deposit is already attached to an accounting transaction. You will need to detach it from within the accounting section of the program.",
  Reconciled:
    "Not allowed to delete. This deposit is attached to an accounting transaction that has been reconciled. You will need to detach it from within the accounting section of the program.",
};
export const deleteOff = ({ DeleteRefusal }: Whole): string | null => (DeleteRefusal ? refusals[DeleteRefusal] : null);

/** The accounts of the program's own accounting that a deposit may go into. None where QuickBooks keeps them, or none is set up. */
export function accountsOf(pref: (name: string) => string): number[] {
  const isOwn = ["", "0"].includes(pref("AccountingSoftware"));
  if (!isOwn || ["", "0"].includes(pref("AccountingIncomeAccount"))) return [];
  return pref("AccountingDepositAccounts")
    .split(",")
    .map(Number)
    .filter((num) => num > 0);
}
/** Which QuickBooks the practice makes its deposits in. The one on a computer is for the Windows app. */
export const quickBooksOf = (pref: (name: string) => string): "Desktop" | "Online" | null => {
  const software = pref("AccountingSoftware");
  return software === "2" ? "Online" : ["", "0"].includes(software) ? null : "Desktop";
};

/** The clinics of its payments, each once. */
export const clinicsText = ({ ClinicNums }: Slip, clinic: (num: number) => string): string =>
  ClinicNums.length > 1 ? "(Multiple)" : ClinicNums.map((num) => (num === 0 ? "Unassigned" : clinic(num))).join("");

/** The newest stands first here: the slip that is being made is above them. */
export const inOrder = (slips: readonly Slip[]): Slip[] => slips.toReversed();

/**
 * What the audit trail says of a slip that was printed: the practice's first layout for slips by its description, as the web server takes it, or
 * the one that comes with the program.
 */
export function slipEntry(
  layouts: readonly { SheetDefNum: number; SheetType: string; Description: string }[],
  today: Day,
): PrintEntry {
  const named = ({ Description }: { Description: string }) => Description.toLowerCase();
  const [own] = layouts
    .filter(({ SheetType }) => SheetType === "DepositSlip")
    .toSorted((one, other) =>
      named(one) === named(other) ? one.SheetDefNum - other.SheetDefNum : named(one) < named(other) ? -1 : 1,
    );
  return { Kind: "Sheet", Date: today, ...(own ? { SheetDefNum: own.SheetDefNum } : { Name: "Deposit Slip" }) };
}
