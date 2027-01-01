// SPDX-License-Identifier: AGPL-3.0-or-later
// One transaction while it is entered: its entries, the simple view of two of them, and what goes out (FormTransactionEdit,
// FormJournalEntryEdit, JournalEntries.cs).
import type { Schemas } from "../../../api/types";
import type { Day } from "../../../ui/dates";
import { type Cents, toCents, toDollars } from "../../../ui/money";
import { type AccountType, debitIsPlus, type Entry } from "./ledger";

export type Whole = Schemas["TransactionEditWindow"];
type Save = Schemas["TransactionSave"];

export interface EntryDraft {
  key: string;
  JournalEntryNum: number | null;
  /** 0: none is chosen yet. */
  account: number;
  debit: Cents | null;
  credit: Cents | null;
  memo: string;
  check: string;
  payee: string;
  notes: string;
  /** On a reconcile: its account and its amounts stay. */
  isReconciled: boolean;
}
export type Invoice = { is: "kept" } | { is: "none" } | { is: "new"; name: string /** In base64. */; data: string };
export interface Draft {
  date: Day | null;
  needsReview: boolean;
  entries: readonly EntryDraft[];
  deposit: number | null;
  payment: number | null;
  invoice: Invoice;
}

type Shared = Pick<EntryDraft, "memo" | "payee" | "notes">;
const blank: Omit<EntryDraft, "key" | "account"> = {
  JournalEntryNum: null,
  debit: null,
  credit: null,
  memo: "",
  check: "",
  payee: "",
  notes: "",
  isReconciled: false,
};
export const newEntry = (key: string, shared: Partial<Shared> = {}): EntryDraft => ({
  ...blank,
  key,
  account: 0,
  ...shared,
});

const centsOf = (amount: number | undefined): Cents | null => (amount ? toCents(amount) : null);
const entryDraft = (one: Entry): EntryDraft => ({
  key: `entry ${one.JournalEntryNum}`,
  JournalEntryNum: one.JournalEntryNum ?? null,
  account: one.AccountNum ?? 0,
  debit: centsOf(one.DebitAmt),
  credit: centsOf(one.CreditAmt),
  memo: one.Memo ?? "",
  check: one.CheckNumber ?? "",
  payee: one.Payee ?? "",
  notes: one.Notes ?? "",
  isReconciled: Boolean(one.ReconcileNum),
});

/** What is stored, as it was read or as a save answers it. */
export type Stored = Pick<Schemas["TransactionWhole"], "Transaction" | "Entries">;
export const draftOf = ({ Transaction, Entries }: Stored): Draft => ({
  date: Entries[0]?.DateDisplayed ?? null,
  needsReview: Entries.some((one) => one.NeedsReview),
  entries: Entries.map(entryDraft),
  deposit: Transaction.DepositNum ?? null,
  payment: Transaction.PayNum ?? null,
  invoice: Transaction.TransactionInvoiceNum ? { is: "kept" } : { is: "none" },
});
/** From the history of an account: one entry is that account's, the other waits for its account. */
export const newDraft = (date: Day, origin: number): Draft => ({
  date,
  needsReview: false,
  entries: [{ ...newEntry("new origin"), account: origin }, newEntry("new other")],
  deposit: null,
  payment: null,
  invoice: { is: "none" },
});

// ---- The simple view -------------------------------------------------------------------------------------------------------------------------

/** One who writes a memo for all writes the payee and the notes for all too. */
export const areShared = (entries: readonly EntryDraft[]): boolean =>
  entries.every(({ memo, payee, notes }) => {
    const [first] = entries;
    return first !== undefined && memo === first.memo && payee === first.payee && notes === first.notes;
  });

const split = (entries: readonly EntryDraft[], origin: number) => {
  const own = entries.find(({ account }) => account === origin);
  return { own, other: entries.find((one) => one !== own) };
};

/** Two entries, one of them of the account whose history it is, and the same words on both. Nothing that a reconcile holds. */
export const isSimple = (entries: readonly EntryDraft[], origin: number): boolean =>
  entries.length === 2 &&
  split(entries, origin).own !== undefined &&
  areShared(entries) &&
  !entries.some(({ isReconciled }) => isReconciled);

export interface Simple extends Shared {
  /** What the account of the history gets; less than 0 is what goes out of it. */
  amount: Cents | null;
  other: number;
  check: string;
}
export function simpleOf(entries: readonly EntryDraft[], origin: number, type: AccountType | undefined): Simple {
  const { own, other } = split(entries, origin);
  const isPlus = debitIsPlus(type);
  const [more, less] = isPlus ? [own?.debit, own?.credit] : [own?.credit, own?.debit];
  return {
    amount: more ?? (less ? -less : null),
    other: other?.account ?? 0,
    memo: own?.memo ?? "",
    payee: own?.payee ?? "",
    notes: own?.notes ?? "",
    check: other?.check || (own?.check ?? ""),
  };
}

/** Both entries after a change in the simple view: what one gets the other gives. */
export function withSimple(
  entries: readonly EntryDraft[],
  origin: number,
  type: AccountType | undefined,
  change: Partial<Simple>,
): readonly EntryDraft[] {
  const { amount, other: account, ...words } = { ...simpleOf(entries, origin, type), ...change };
  const { own } = split(entries, origin);
  const isDebit = amount !== null && amount > 0 === debitIsPlus(type);
  const size = amount ? Math.abs(amount) : null;
  return entries.map((one) =>
    one === own
      ? { ...one, ...words, debit: isDebit ? size : null, credit: isDebit ? null : size }
      : { ...one, ...words, account, debit: isDebit ? null : size, credit: isDebit ? size : null },
  );
}

/**
 * Back to the simple view with two entries at most. What lacks is made; the words are those of the account's own entry. `null`: none of them
 * is of that account, so there is nothing that it could show.
 */
export function asSimple(
  entries: readonly EntryDraft[],
  origin: number,
  type: AccountType | undefined,
  nextKey: () => string,
): readonly EntryDraft[] | null {
  if (entries.length > 2) return null;
  const [first] = entries;
  if (entries.length === 2 && !split(entries, origin).own) return null;
  const own = split(entries, origin).own ?? {
    ...newEntry(nextKey()),
    account: origin,
    ...(first && {
      debit: first.credit,
      credit: first.debit,
      memo: first.memo,
      payee: first.payee,
      notes: first.notes,
    }),
  };
  const other = entries.find((one) => one !== own) ?? newEntry(nextKey());
  const both = [own, other];
  return withSimple(both, origin, type, {});
}

/** "Same for all": the words of one on every entry. */
export const spread = (entries: readonly EntryDraft[], { memo, payee, notes }: Shared): readonly EntryDraft[] =>
  entries.map((one) => ({ ...one, memo, payee, notes }));

// ---- What is wrong, and what goes out ----------------------------------------------------------------------------------------------------------

export const sums = (entries: readonly EntryDraft[]): { debit: Cents; credit: Cents } => ({
  debit: entries.reduce((sum, { debit }) => sum + (debit ?? 0), 0),
  credit: entries.reduce((sum, { credit }) => sum + (credit ?? 0), 0),
});

export function entriesFault(entries: readonly EntryDraft[], isSimpleShown: boolean): string | null {
  if (isSimpleShown) return entries.every(({ account }) => account) ? null : "Please select an account first.";
  const { debit, credit } = sums(entries);
  if (debit !== credit) return "Debits and Credits must be equal.";
  if (entries.length < 2) return "A transaction needs at least two entries. To remove it, use Delete.";
  if (entries.some(({ account }) => !account)) return "Accounts must be selected for each entry first.";
  if (entries.some((one) => one.debit && one.credit)) return "Only one amount can be filled in.";
  const isEmpty = (one: EntryDraft) => !one.debit && !one.credit;
  return entries.some(isEmpty) && !entries.every(isEmpty) ? "One amount must be filled in." : null;
}

export function bodyOf(
  mine: Draft,
  before: Draft,
  { TransactionNum, origin }: { TransactionNum: number | null; origin: number | null },
): Save {
  return {
    ...(TransactionNum && { TransactionNum }),
    AccountNumOrigin: origin,
    DateDisplayed: mine.date ?? "",
    NeedsReview: mine.needsReview,
    ...(mine.deposit !== before.deposit && { DepositNum: mine.deposit }),
    ...(mine.payment !== before.payment && { PayNum: null }),
    ...(mine.invoice.is === "none" && before.invoice.is !== "none" && { Invoice: null }),
    ...(mine.invoice.is === "new" && { Invoice: { FileName: mine.invoice.name, InvoiceData: mine.invoice.data } }),
    Entries: mine.entries.map((one) => ({
      ...(one.JournalEntryNum && { JournalEntryNum: one.JournalEntryNum }),
      AccountNum: one.account,
      DebitAmt: toDollars(one.debit ?? 0),
      CreditAmt: toDollars(one.credit ?? 0),
      Memo: one.memo,
      CheckNumber: one.check,
      Payee: one.payee,
      Notes: one.notes,
    })),
  };
}

/** About 12 MB, as it is in base64. */
export const mostInvoice = 16_777_215;
