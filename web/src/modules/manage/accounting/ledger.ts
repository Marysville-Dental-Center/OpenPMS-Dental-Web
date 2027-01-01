// SPDX-License-Identifier: AGPL-3.0-or-later
// Accounts and their history: what is shown, found and summed (FormAccounting, FormJournal). Balances come from the API.
import type { Schemas } from "../../../api/types";
import { type Cents, showMoney, toCents } from "../../../ui/money";

export type Account = Schemas["AccountChoice"];
export type AccountType = Schemas["AccountType"];
export type RegisterRow = Schemas["AccountRegisterRow"];
export type Entry = Schemas["JournalEntry"];

export const accountTypes: readonly AccountType[] = ["Asset", "Liability", "Equity", "Income", "Expense"];

/** What a debit does to the balance. A checking account is an asset: a debit is money that came in. */
export const debitIsPlus = (type: AccountType | undefined): boolean => type === "Asset" || type === "Expense";
/** "Debit (+)", "Credit (-)" */
export const debitHead = (type: AccountType | undefined): string => `Debit ${debitIsPlus(type) ? "(+)" : "(-)"}`;
export const creditHead = (type: AccountType | undefined): string => `Credit ${debitIsPlus(type) ? "(-)" : "(+)"}`;

/** #rrggbb of the API's number. White says nothing. */
export function colorOf(color: number | undefined): string | undefined {
  if (!color) return undefined;
  const rgb = (color + 0x1000000) % 0x1000000;
  const hex = `#${(rgb < 0 ? rgb + 0x1000000 : rgb).toString(16).padStart(6, "0")}`;
  return hex === "#ffffff" ? undefined : hex;
}
/** Without a transparent part, as the Windows app keeps it. */
export const colorNumber = (hex: string): number => Number.parseInt(hex.slice(1), 16) - 0x1000000;

// ---- The chart of accounts ----------------------------------------------------------------------------------------------------------------

export type ChartRow = { key: string; type: AccountType; sum: Cents } | { key: number; type: AccountType; of: Account };
export const isAccount = (row: ChartRow): row is Extract<ChartRow, { of: Account }> => "of" in row;

const sumOf = (accounts: readonly Account[]): Cents =>
  accounts.reduce((sum, { Balance }) => sum + toCents(Balance ?? 0), 0);

/** Each type with its sum, and its accounts below it, in the order of the API. */
export const chartOf = (accounts: readonly Account[], types: readonly AccountType[]): readonly ChartRow[] =>
  types.flatMap((type) => {
    const own = accounts.filter(({ AcctType }) => AcctType === type);
    if (own.length === 0) return [];
    return [{ key: type, type, sum: sumOf(own) }, ...own.map((of) => ({ key: of.AccountNum ?? 0, type, of }))];
  });

export const earned = (accounts: readonly Account[]): Cents =>
  sumOf(accounts.filter(({ AcctType }) => AcctType === "Income")) -
  sumOf(accounts.filter(({ AcctType }) => AcctType === "Expense"));

// ---- The history of one account -------------------------------------------------------------------------------------------------------------

export interface HistoryRow {
  key: string;
  of: RegisterRow;
  entry: Entry | null;
  memo: string;
}

export const historyOf = (rows: readonly RegisterRow[]): readonly HistoryRow[] =>
  rows.map((of) => ({
    key: of.Entry ? `entry ${of.Entry.JournalEntryNum}` : `${of.Kind} ${of.DateDisplayed}`,
    of,
    entry: of.Entry,
    memo: of.Kind === "Entry" ? (of.Entry?.Memo ?? "") : of.Kind === "Auto" ? "(auto)" : "(starting balance)",
  }));

export interface Filter {
  text: string;
  amount: Cents | null;
  most: Cents | null;
}
/** One amount is looked for exactly; with a second one it is from the first to the second. The balances stay those of the account. */
export function fits({ of, entry, memo }: HistoryRow, { text, amount, most }: Filter): boolean {
  const [debit, credit] = [toCents(of.DebitAmt), toCents(of.CreditAmt)];
  if (most === null) {
    if (amount && amount !== debit && amount !== credit) return false;
  } else {
    const isBetween = (cents: Cents) => cents >= (amount ?? 0) && cents <= most;
    if ((credit === 0 && !isBetween(debit)) || (debit === 0 && !isBetween(credit))) return false;
  }
  const typed = text.trim().toLowerCase();
  const words = [memo, entry?.CheckNumber, entry?.Splits, entry?.Payee, entry?.Notes];
  return !typed || words.some((one) => one?.toLowerCase().includes(typed));
}

export const amountText = (amount: number | undefined): string => (amount ? showMoney(toCents(amount)) : "");
/** In a cell there is room for the first line. */
export function firstLine(text: string | undefined): string {
  const [first = "", ...others] = (text ?? "").trim().split(/\r?\n/);
  return others.length > 0 ? `${first}...` : first;
}

/** What the accounts of income and expense have goes back to 0 each year; the others show the year before too. */
export function beginOf(type: AccountType | undefined, to: string): string {
  const year = Number(to.slice(0, 4));
  return `${type === "Income" || type === "Expense" ? year : year - 1}-01-01`;
}

const refusals: Readonly<Record<string, string>> = {
  accounting_locked: "Locked by Administrator.",
  too_few_entries: "A transaction needs at least two entries. To remove it, use Delete.",
  not_balanced: "Debits and Credits must be equal.",
  account_not_found: "An account of this transaction was deleted on another computer. Please select another account.",
  deposit_not_found: "The attached deposit was deleted on another computer. Detach it, or attach another one.",
  reconciled:
    "An entry is attached to a reconcile: its account and its amounts can't change. Look at the transaction again.",
  reconcile_locked: "It is attached to a reconcile that is locked.",
  not_matching: "Target change must match sum of transactions.",
  entry_taken:
    "An entry was cleared by another reconcile meanwhile. The entries were read again. Please look at the sum.",
  record_changed: "An entry was changed meanwhile. The entries were read again. Please look at the sum.",
  wrong_account: "An entry belongs to another account now. The entries were read again. Please look at the sum.",
  invoice_too_large: "Invoice cannot be greater than about 12MB.",
  account_has_entries: "Not allowed to delete an account with existing journal entries.",
  account_in_setup: "Account is in use in the setup section.",
  retained_earnings:
    "This is the retained earnings account. It can't be deleted or made inactive, and its type is fixed.",
  description_required: "Description is required.",
  invalid_pay_types: "Each payment type needs at least one account.",
};
/** In the words of the Windows app, where it has some. */
export const refusalOf = (code: string | undefined): string | undefined => (code ? refusals[code] : undefined);
