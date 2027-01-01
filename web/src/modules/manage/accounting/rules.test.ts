// SPDX-License-Identifier: AGPL-3.0-or-later
// The rules of the books: signs, the simple view, what balances, what is found, and the lock of a reconcile.
import { expect, test } from "vitest";
import {
  type Account,
  beginOf,
  chartOf,
  colorNumber,
  colorOf,
  creditHead,
  debitHead,
  earned,
  firstLine,
  fits,
  historyOf,
  type RegisterRow,
} from "./ledger";
import { isFound, bodyOf as reconcileBody, draftOf as reconcileDraft, sumOf, target } from "./reconcile";
import {
  asSimple,
  bodyOf,
  type EntryDraft,
  entriesFault,
  isSimple,
  newDraft,
  newEntry,
  simpleOf,
  withSimple,
} from "./transaction";

const account = (AccountNum: number, AcctType: Account["AcctType"], Balance: number): Account =>
  ({ AccountNum, AcctType, Balance, Description: `Account ${AccountNum}`, ETag: '"1"' }) as Account;

test("the chart: each type with its sum, and what was earned", () => {
  const all = [
    account(1, "Asset", 100.1),
    account(2, "Asset", 0.2),
    account(6, "Income", 50),
    account(7, "Expense", 20.5),
  ];
  expect(chartOf(all, ["Asset", "Equity"]).map((row) => ("sum" in row ? [row.key, row.sum] : row.key))).toEqual([
    ["Asset", 10_030],
    1,
    2,
  ]);
  expect(earned(all)).toBe(2950);
  expect([debitHead("Asset"), creditHead("Asset"), debitHead("Income")]).toEqual([
    "Debit (+)",
    "Credit (-)",
    "Debit (-)",
  ]);
  expect(colorOf(-1)).toBeUndefined();
  expect(colorOf(-3342388)).toBe("#ccffcc");
  expect(colorNumber("#ccffcc")).toBe(-3342388);
  expect([beginOf("Asset", "2027-01-12"), beginOf("Expense", "2027-01-12")]).toEqual(["2026-01-01", "2027-01-01"]);
});

const row = (DebitAmt: number, CreditAmt: number, Entry: object | null = {}): RegisterRow =>
  ({
    Kind: Entry ? "Entry" : "Auto",
    DateDisplayed: "2026-12-31",
    DebitAmt,
    CreditAmt,
    Balance: 1,
    Entry,
  }) as RegisterRow;

test("one amount is looked for exactly, two are from the first to the second", () => {
  const rows = historyOf([row(20, 0, { Memo: "Gloves", Payee: "Example Supply" }), row(0, 35), row(0, 0, null)]);
  const found = (amount: number | null, most: number | null, text = "") =>
    rows.filter((one) => fits(one, { text, amount, most })).map(({ of }) => of.DebitAmt || of.CreditAmt);
  expect(found(2000, null)).toEqual([20]);
  expect(found(1000, 3000)).toEqual([20]);
  expect(found(null, 9000)).toEqual([20, 35, 0]);
  expect(found(null, null, "supply")).toEqual([20]);
  expect(rows[2]?.memo).toBe("(auto)");
  expect(firstLine("One\nTwo")).toBe("One...");
});

const entry = (key: string, account: number, debit: number | null, credit: number | null, more = {}): EntryDraft => ({
  ...newEntry(key),
  account,
  debit,
  credit,
  ...more,
});

test("the simple view: what goes out of a checking account is less than 0, and a credit card the other way", () => {
  const both = [entry("a", 1, null, 500), entry("b", 7, 500, null)];
  expect(isSimple(both, 1)).toBe(true);
  expect(simpleOf(both, 1, "Asset")).toMatchObject({ amount: -500, other: 7 });
  // The same two from the other side: an expense grows with a debit.
  expect(simpleOf(both, 7, "Expense")).toMatchObject({ amount: 500, other: 1 });
  expect(simpleOf(both, 1, "Liability").amount).toBe(500);
  const changed = withSimple(both, 1, "Asset", { amount: 200, memo: "Back", check: "12" });
  expect(changed).toMatchObject([
    { account: 1, debit: 200, credit: null, memo: "Back", check: "12" },
    { account: 7, debit: null, credit: 200, memo: "Back", check: "12" },
  ]);
  expect(isSimple([...both, entry("c", 8, null, null)], 1)).toBe(false);
  expect(isSimple([both[0] as EntryDraft, { ...(both[1] as EntryDraft), memo: "Other" }], 1)).toBe(false);
  expect(isSimple([{ ...(both[0] as EntryDraft), isReconciled: true }, both[1] as EntryDraft], 1)).toBe(false);
});

test("back to the simple view: what lacks is made, and three entries or those of other accounts can't", () => {
  let count = 0;
  const key = () => `new ${++count}`;
  expect(asSimple([entry("a", 7, 300, null)], 1, "Asset", key)).toMatchObject([
    { account: 1, debit: null, credit: 300 },
    { account: 7, debit: 300, credit: null },
  ]);
  expect(asSimple([], 1, "Asset", key)).toMatchObject([{ account: 1 }, { account: 0 }]);
  expect(asSimple([entry("a", 7, 1, null), entry("b", 8, null, 1)], 1, "Asset", key)).toBeNull();
  expect(
    asSimple([entry("a", 1, 1, null), entry("b", 8, null, 1), entry("c", 7, 1, null)], 1, "Asset", key),
  ).toBeNull();
});

test("what can't be saved", () => {
  const good = [entry("a", 1, null, 500), entry("b", 7, 300, null), entry("c", 8, 200, null)];
  expect(entriesFault(good, false)).toBeNull();
  expect(entriesFault(good.slice(0, 2), false)).toBe("Debits and Credits must be equal.");
  expect(entriesFault([entry("a", 1, null, null)], false)).toMatch(/at least two entries/);
  expect(entriesFault([entry("a", 1, 5, null), entry("b", 0, null, 5)], false)).toMatch(/Accounts must be selected/);
  expect(entriesFault([entry("a", 1, 5, 5), entry("b", 7, 5, 5)], false)).toMatch(/Only one amount/);
  expect(entriesFault([...good, entry("d", 8, null, null)], false)).toBe("One amount must be filled in.");
  // A transaction of 0.00 has none at all.
  expect(entriesFault([entry("a", 1, null, null), entry("b", 7, null, null)], false)).toBeNull();
  expect(entriesFault(newDraft("2027-01-12", 1).entries, true)).toBe("Please select an account first.");
});

test("what goes out: only what was attached or detached is named", () => {
  const before = { ...newDraft("2027-01-12", 1), deposit: 61, invoice: { is: "kept" as const } };
  const of = { TransactionNum: 5, origin: 1 };
  const same = bodyOf(before, before, of);
  expect(same).not.toHaveProperty("DepositNum");
  expect(same).not.toHaveProperty("Invoice");
  const mine = { ...before, deposit: null, invoice: { is: "none" as const } };
  expect(bodyOf(mine, before, of)).toMatchObject({ DepositNum: null, Invoice: null, TransactionNum: 5 });
  const added = bodyOf({ ...before, invoice: { is: "new", name: "a.pdf", data: "QQ==" } }, before, of);
  expect(added.Invoice).toEqual({ FileName: "a.pdf", InvoiceData: "QQ==" });
});

test("a reconcile: what the statement says is what the marked entries come to", () => {
  const entries = [
    { JournalEntryNum: 1, DebitAmt: 100.1, CreditAmt: 0, ReconcileNum: 9 },
    { JournalEntryNum: 2, DebitAmt: 0, CreditAmt: 30.05, ReconcileNum: 9 },
    { JournalEntryNum: 3, DebitAmt: 5, CreditAmt: 0, ReconcileNum: null },
  ];
  const before = reconcileDraft(
    { ReconcileNum: 9, StartingBal: 10, EndingBal: 80.05, DateReconcile: "2027-01-01", IsLocked: true },
    entries,
    "2027-01-12",
  );
  expect(sumOf(entries, before.cleared)).toBe(7005);
  expect(target(before)).toBe(7005);
  const how = { ReconcileNum: 9, AccountNum: 1, wasUnlocked: false };
  expect(reconcileBody(before, before, how)).toMatchObject({
    ReconcileNum: 9,
    IsLocked: true,
    JournalEntryNums: [1, 2],
  });
  expect(reconcileBody(before, before, how)).not.toHaveProperty("Unlock");
  // Unlocked, changed and locked again.
  const changed = { ...before, end: 8505, cleared: new Set([1, 2, 3]) };
  expect(reconcileBody(changed, before, { ...how, wasUnlocked: true })).toMatchObject({ Unlock: true, IsLocked: true });
  expect(reconcileBody(before, before, { ...how, wasUnlocked: true })).not.toHaveProperty("Unlock");
  expect(reconcileBody({ ...before, isLocked: false }, before, how)).toMatchObject({ Unlock: true, IsLocked: false });
  expect(isFound(entries[1] ?? {}, 3005)).toBe(true);
  expect(isFound(entries[1] ?? {}, 0)).toBe(false);
});
