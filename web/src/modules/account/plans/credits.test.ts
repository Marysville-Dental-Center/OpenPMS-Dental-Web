// SPDX-License-Identifier: AGPL-3.0-or-later
// The treatment credits of a made-up plan: Anna's filling of 320.00 with 200.00 left, planned work, and an amount of no procedure.
import { expect, test } from "vitest";
import type { Schemas } from "../../../api/types";
import { work } from "../payments/testing";
import { listsOf } from "../testing";
import {
  type Credit,
  completedTx,
  creditFault,
  creditFor,
  creditsFault,
  creditsForAll,
  creditsOf,
  freeCredit,
  isOfOther,
  lockedText,
  lockedUntil,
  totalTx,
  workRows,
} from "./credits";

const today = "2027-01-15";
const lists = listsOf();
const enforced = listsOf({ prefs: { RigorousAccounting: "0" } });
const lax = listsOf({ prefs: { RigorousAccounting: "1" } });
const plan = { PatNum: 1, PayPlan: { PayPlanNum: 7 } };
const on = (PayPlanNum: number, Principal: number, IsDynamic = false) => ({ PayPlanNum, Principal, IsDynamic });
const credit = (num: number, ProcNum: number, amount: number, day: string | null = "2026-12-10"): Credit => ({
  ...{ num, day, amount, Note: "", ProcNum },
});
/** 120.00 of it are on this plan already, so 80.00 are left without it and 200.00 before. */
const filling = work(11, 80, { Date: "2026-09-15", OnPlans: [on(7, 120)] });
const planned = work(14, 200, { Date: null }, { ProcStatus: "TP" });

test("the credits as they are stored: work that isn't done has no day", () => {
  const Charges: Schemas["PayPlanCharge"][] = [
    { PayPlanChargeNum: 3, ChargeType: "Credit", ChargeDate: "9999-12-31", Principal: 200, ProcNum: 14 },
    { PayPlanChargeNum: 4, ChargeType: "Credit", ChargeDate: "2026-12-10", Principal: 120, ProcNum: 11 },
    { PayPlanChargeNum: 5, ChargeType: "Debit", ChargeDate: "2027-01-01", Principal: 320 },
  ];
  const credits = creditsOf({ Charges });
  expect(credits.map(({ num, day, amount }) => [num, day, amount])).toEqual([
    [3, null, 20000],
    [4, "2026-12-10", 12000],
  ]);
  expect(totalTx(credits)).toBe(32000);
  expect(completedTx(credits)).toBe(12000);
});

test("what is left before the plan, and after each of its credits; what is on none stands at the end", () => {
  const credits = [
    credit(1, 11, 12000),
    credit(-1, 11, 5000, "2027-01-01"),
    credit(2, 0, 1000),
    credit(3, 14, 20000, null),
  ];
  const rows = workRows(plan, [planned, filling], credits, lists);
  expect(rows.map((one) => [one.ProcNum, one.before, one.credits.map(({ left }) => left)])).toEqual([
    [11, 20000, [8000, 3000]],
    [14, 20000, [0]],
    [0, null, [null]],
  ]);
  expect(rows.at(-1)?.date).toBe("Unattached");
});

test("which work shows: with something left, or on this plan; of the patient alone", () => {
  const paid = work(12, 0);
  const onPlan = work(15, 0, { OnPlans: [on(7, 50)] });
  const ofBen = work(13, 10, { PatNum: 2 });
  // Money that is on nothing pays it.
  const implicit = work(16, 0, { LeftAttached: 30 });
  const all = [paid, onPlan, ofBen, implicit];
  const shown = (how = {}) => workRows(plan, all, [], lists, how).map((one) => one.ProcNum);
  expect(shown()).toEqual([15]);
  expect(shown({ isImplicit: true })).toEqual([16, 15]);
  expect(shown({ isAttachedOnly: true })).toEqual([]);
  // What the account doesn't have any more is known by its credit.
  const gone = workRows(plan, [], [{ ...credit(1, 99, 500), Note: "EX009: Made up" }], lists);
  expect(gone[0]).toMatchObject({ ProcNum: 99, text: "EX009: Made up", before: null });
});

test("one more is for what is left, today; of planned work without a day", () => {
  const credits = [credit(1, 11, 12000), credit(-1, 11, 5000)];
  const [done, later] = workRows(plan, [planned, filling], credits, lists);
  if (!done || !later) throw new Error("missing");
  expect(creditFor(done, credits, today)).toMatchObject({ num: -2, day: today, amount: 3000, ProcNum: 11 });
  expect(creditFor(later, credits, today)).toMatchObject({ num: -2, day: null, amount: 20000, ProcNum: 14 });
});

test("for all that are chosen: none for what is paid off, nor for what another plan charges", () => {
  const onOther = work(17, 60, { OnPlans: [on(8, 0, true)] });
  const credits = [credit(1, 11, 20000)];
  const rows = workRows(plan, [filling, planned, onOther], credits, lists);
  const all = creditsForAll(rows, credits, today);
  expect(all.credits.map(({ num, ProcNum, amount }) => [num, ProcNum, amount])).toEqual([
    [1, 11, 20000],
    [-1, 14, 20000],
  ]);
  expect(all.skipped).toBe(1);
});

test("where accounting is enforced, a credit has a procedure, but for an adjustment", () => {
  const free = { ...freeCredit([], today), amount: 500 };
  expect(creditFault(free, enforced)).toMatch(/must have a procedure/);
  expect(creditFault({ ...free, amount: -500 }, enforced)).toBeUndefined();
  expect(creditFault(free, lax)).toBeUndefined();
  expect(creditFault({ ...free, amount: 0 }, lax)).toBe("Please enter a valid amount.");
  expect(creditsFault([credit(1, 11, 100), free], enforced)).toMatch(/must have a procedure/);
  expect(creditsFault([credit(1, 11, 100), { ...free, amount: -500 }], enforced)).toBeUndefined();
});

test("a plan is closed also with a credit of no procedure that comes to nothing", () => {
  const free = { ...freeCredit([], today), amount: 500 };
  expect(creditsFault([free, { ...free, num: -2, amount: -500 }], enforced)).toBeUndefined();
});

test("the lock of the practice, by the day of a credit", () => {
  const until = (prefs: Record<string, string>, isAdmin = false) => lockedUntil(listsOf({ prefs }), today, isAdmin);
  const SecurityLockDate = "2026-12-31";
  expect(until({})).toBeNull();
  expect(until({ SecurityLockDate: "0001-01-01", SecurityLockDays: "0" })).toBeNull();
  expect(until({ SecurityLockDate })).toBe("2026-12-31");
  expect(until({ SecurityLockDays: "5" })).toBe("2027-01-10");
  // The later of both counts.
  expect(until({ SecurityLockDate, SecurityLockDays: "5" })).toBe("2027-01-10");
  expect(until({ SecurityLockDate, SecurityLockDays: "30" })).toBe("2026-12-31");
  expect(until({ SecurityLockDate }, true)).toBeNull();
  expect(until({ SecurityLockDate, SecurityLockIncludesAdmin: "1" }, true)).toBe("2026-12-31");
  // Without the preference plans are locked too.
  expect(until({ SecurityLockDate, PayPlansIncludeInGlobalLock: "1" })).toBe("2026-12-31");
  expect(until({ SecurityLockDate, PayPlansIncludeInGlobalLock: "0" })).toBeNull();
  expect(lockedText("2026-12-31", "2026-12-31")).toBe("Locked by Administrator: the days until 12/31/2026 are closed.");
  expect(lockedText("2027-01-01", "2026-12-31")).toBeUndefined();
  expect(lockedText(null, "2026-12-31")).toBeUndefined();
});

test("work of another provider than the plan's", () => {
  const rows = workRows(plan, [work(11, 80, { ProvNum: 92 })], [credit(1, 11, 100)], lists);
  expect(isOfOther(rows, 91)).toBe(true);
  expect(isOfOther(rows, 92)).toBe(false);
  expect(isOfOther(workRows(plan, [work(11, 80, { ProvNum: 92 })], [], lists), 91)).toBe(false);
});
