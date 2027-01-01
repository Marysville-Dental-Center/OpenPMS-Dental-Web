// SPDX-License-Identifier: AGPL-3.0-or-later
// A bank reconciliation while entries are marked (FormReconcileEdit).
import type { Schemas } from "../../../api/types";
import type { Day } from "../../../ui/dates";
import { type Cents, toCents, toDollars } from "../../../ui/money";
import type { Entry } from "./ledger";

export type Reconcile = Schemas["Reconcile"];
export type Window = Schemas["ReconcileEditWindow"];

export interface Draft {
  date: Day | null;
  start: Cents | null;
  end: Cents | null;
  isLocked: boolean;
  /** The entries that it clears. */
  cleared: ReadonlySet<number>;
}

export const draftOf = (of: Reconcile | null, entries: readonly Entry[], today: Day): Draft => ({
  date: of ? (of.DateReconcile ?? null) : today,
  start: toCents(of?.StartingBal ?? 0),
  end: toCents(of?.EndingBal ?? 0),
  isLocked: of?.IsLocked ?? false,
  cleared: new Set(entries.filter((one) => one.ReconcileNum).map((one) => one.JournalEntryNum ?? 0)),
});

/** What the statement says that has changed. */
export const target = ({ start, end }: Draft): Cents => (end ?? 0) - (start ?? 0);
/** What the marked entries come to. */
export const sumOf = (entries: readonly Entry[], cleared: ReadonlySet<number>): Cents =>
  entries
    .filter((one) => cleared.has(one.JournalEntryNum ?? 0))
    .reduce((sum, one) => sum + toCents(one.DebitAmt ?? 0) - toCents(one.CreditAmt ?? 0), 0);

const areSame = (one: ReadonlySet<number>, other: ReadonlySet<number>): boolean =>
  one.size === other.size && [...one].every((num) => other.has(num));
export const isChanged = (mine: Draft, before: Draft): boolean =>
  mine.date !== before.date ||
  mine.start !== before.start ||
  mine.end !== before.end ||
  mine.isLocked !== before.isLocked ||
  !areSame(mine.cleared, before.cleared);

/** What others have saved meanwhile, with what this person changed over it. An entry that is gone, or that isn't free any more, can't be cleared. */
export const mergedDraft = (before: Draft, mine: Draft, now: Draft, entries: ReadonlySet<number>): Draft => {
  const cleared = new Set(now.cleared);
  for (const num of mine.cleared) if (!before.cleared.has(num) && entries.has(num)) cleared.add(num);
  for (const num of before.cleared) if (!mine.cleared.has(num)) cleared.delete(num);
  return {
    date: mine.date === before.date ? now.date : mine.date,
    start: mine.start === before.start ? now.start : mine.start,
    end: mine.end === before.end ? now.end : mine.end,
    isLocked: mine.isLocked === before.isLocked ? now.isLocked : mine.isLocked,
    cleared,
  };
};

export const bodyOf = (
  mine: Draft,
  before: Draft,
  {
    ReconcileNum,
    AccountNum,
    wasUnlocked,
  }: {
    ReconcileNum: number | null;
    AccountNum: number;
    /** Somebody took the lock off here. */
    wasUnlocked: boolean;
  },
): Schemas["ReconcileSave"] => {
  const isReopened =
    before.isLocked && wasUnlocked && mine.isLocked && isChanged({ ...mine, isLocked: before.isLocked }, before);
  return {
    ...(ReconcileNum ? { ReconcileNum } : { AccountNum }),
    DateReconcile: mine.date ?? "",
    StartingBal: toDollars(mine.start ?? 0),
    EndingBal: toDollars(mine.end ?? 0),
    IsLocked: mine.isLocked,
    ...((isReopened || !mine.isLocked) && { Unlock: true }),
    // All of them: one that is left out would be free again.
    JournalEntryNums: [...mine.cleared].sort((one, other) => one - other),
  };
};

/** An amount that is looked for stands out, whichever side it is on. */
export const isFound = (one: Entry, amount: Cents | null): boolean => {
  const [debit, credit] = [toCents(one.DebitAmt ?? 0), toCents(one.CreditAmt ?? 0)];
  if (amount === null) return false;
  return amount === 0 ? debit === 0 && credit === 0 : amount === debit || amount === credit;
};
