// SPDX-License-Identifier: AGPL-3.0-or-later
// Which entry of a transaction a check is written for, and why none can be printed (CheckSheets.cs). The server draws it and asks the same again.
import type { EntryDraft } from "./transaction";

type Entry = Pick<EntryDraft, "account" | "debit" | "credit" | "check" | "payee">;

/** The one entry of the account, or the only one of several that takes money out of it. */
export function checkEntry<One extends Entry>(entries: readonly One[], account: number | null): One | undefined {
  const own = entries.filter((one) => one.account === account);
  if (own.length === 1) return own[0];
  const [first, ...others] = own.filter(({ credit }) => (credit ?? 0) > 0);
  return others.length === 0 ? first : undefined;
}

/** `null`: it can be printed. */
export function checkFault(entries: readonly Entry[], account: number | null): string | null {
  const one = checkEntry(entries, account);
  if (!one) return "The transaction must have exactly one credit to this account to print a check.";
  if ((one.credit ?? 0) - (one.debit ?? 0) <= 0)
    return "A check must be a payment out of this account (a credit) of more than zero.";
  if (!one.payee.trim()) return "A Payee is required to print a check.";
  if (!one.check.trim()) return "A Check Number is required to print a check.";
  return null;
}
