// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { listsOf } from "../testing";
import groupAmounts from "./group-amount.json";
import { onPlan, planRows, plansFor, toChoose } from "./pay-plans";
import {
  chargeRows,
  freeSplits,
  isOn,
  outstanding,
  overFamily,
  partsOf,
  payCharge,
  payRows,
  planned,
  propose,
  restName,
  type Split,
  splitFault,
  splitOn,
  storedSplits,
  typeText,
} from "./splits";
import { adjusted, ofPlan, owed, payer, work } from "./testing";

const prefs = { RigorousAccounting: "0", PrepaymentUnearnedType: "41", TpUnearnedType: "42", PayPlansVersion: "2" };
const lists = listsOf({ prefs });
const byHand = listsOf({ prefs: { ...prefs, RigorousAccounting: "2" } });
const short = (splits: readonly { ProcNum: number; AdjNum: number; UnearnedType: number; amount: number }[]) =>
  splits.map(({ ProcNum, AdjNum, UnearnedType, amount }) => [ProcNum || AdjNum || `unearned ${UnearnedType}`, amount]);

test("an amount pays the oldest first, and the rest is Unearned; planned work gets nothing", () => {
  expect(short(propose({ amount: 5000, payer, charges: owed }, lists))).toEqual([
    [11, 3880],
    [12, 1120],
  ]);
  expect(short(propose({ amount: 8500, payer, charges: owed }, lists))).toEqual([
    [11, 3880],
    [12, 1435],
    [13, 1285],
    ["unearned 41", 1900],
  ]);
});

test("what was selected goes first, then the one who pays", () => {
  const first = new Set(["procedure 13"]);
  expect(short(propose({ amount: 2000, payer, charges: owed, first }, lists))).toEqual([
    [13, 1285],
    [11, 715],
  ]);
  const ofBen = { ...payer, PatNum: 2 };
  expect(short(propose({ amount: 2000, payer: ofBen, charges: owed, prefersPayer: true }, lists))[0]).toEqual([
    13, 1285,
  ]);
});

test("nothing is proposed for nothing, for money given back, and where the practice splits by hand", () => {
  expect(propose({ amount: 0, payer, charges: owed }, lists)).toEqual([]);
  expect(propose({ amount: -500, payer, charges: owed }, lists)).toEqual([]);
  expect(propose({ amount: 500, payer, charges: owed }, byHand)).toEqual([]);
});

test("no credit pays a plan's charge for planned work by itself", () => {
  const charges = [ofPlan(21, 50, { IsPlanned: true }), ofPlan(22, 30)];
  expect(propose({ amount: 3000, payer, charges }, lists)).toMatchObject([{ PayPlanChargeNum: 22, amount: 3000 }]);
});

test("the list: what is left before this payment, what it takes, what is left then", () => {
  const splits = propose({ amount: 5000, payer, charges: owed }, lists);
  const rows = chargeRows(owed, splits, lists);
  expect(
    rows.map(({ code, tooth, type, original, open, here, left }) => [code, tooth, type, original, open, here, left]),
  ).toEqual([
    ["EX001", "19", "Made-up filling", 32000, 3880, 3880, 0],
    ["Adjust", "", "Made-up Discount", 1435, 1435, 1120, 315],
    ["EX001", "19", "Made-up filling", 32000, 1285, 0, 1285],
    ["EX001", "19", "Made-up filling", 32000, 20000, 0, 20000],
  ]);
  expect(outstanding(rows).map(({ key }) => key)).toEqual(["procedure 11", "adjustment 12", "procedure 13"]);
  expect(planned(rows).map(({ key }) => key)).toEqual(["procedure 14"]);
});

test("a settled charge shows only when this payment is on it", () => {
  const settled = [work(11, 0)];
  expect(outstanding(chargeRows(settled, [], lists))).toEqual([]);
  expect(outstanding(chargeRows(settled, [splitOn(work(11, 0), 100, lists)], lists))).toHaveLength(1);
});

test("Pay: each row in full as far as the payment goes, and in full without an amount", () => {
  const rows = outstanding(chargeRows(owed, [], lists));
  expect(short(payRows(rows, 5000, [], lists))).toEqual([
    [11, 3880],
    [12, 1120],
  ]);
  expect(short(payRows(rows, 0, [], lists))).toEqual([
    [11, 3880],
    [12, 1435],
    [13, 1285],
  ]);
  const before = payRows(rows.slice(0, 1), 3880, [], lists);
  expect(payRows(rows.slice(1), 3880, before, lists)).toEqual(before);
});

test("an amount typed beside a charge: one split, a changed one, none", () => {
  const charge = work(11, 38.8);
  const one = payCharge(charge, 2000, [], lists);
  expect(short(one)).toEqual([[11, 2000]]);
  expect(short(payCharge(charge, 1500, one, lists))).toEqual([[11, 1500]]);
  expect(payCharge(charge, 0, one, lists)).toEqual([]);
});

// Both programs are tested with these cases.
test.each(groupAmounts)("one amount for several charges: $Name", ({ Charges, Amount, Splits }) => {
  const charges = Charges.map(({ Left, ...of }, at) => ({ ...work(at + 1, Left / 100), ...of }));
  const parts = [...partsOf(chargeRows(charges, [], lists), Amount)];
  const splits = parts.reduce<readonly Split[]>((all, [row, part]) => payCharge(row.charge, part, all, lists), []);
  // Each has the patient, the provider and the clinic of its charge, and none is of nothing.
  const wanted = Charges.flatMap(({ PatNum, ProvNum, ClinicNum }, at) => {
    const amount = Splits[at];
    return amount == null ? [] : [{ ProcNum: at + 1, PatNum, ProvNum, ClinicNum, amount }];
  });
  expect(splits).toHaveLength(wanted.length);
  expect(splits).toMatchObject(wanted);
});

test("an amount for no charge goes nowhere, and one that is entered anew takes the place of the other", () => {
  expect(partsOf([], 100).size).toBe(0);
  const charges = [work(1, 50), work(2, 30)];
  const enter = (amount: number, before: readonly Split[]) =>
    [...partsOf(chargeRows(charges, before, lists), amount)].reduce(
      (all, [row, part]) => payCharge(row.charge, part, all, lists),
      before,
    );
  expect(enter(4000, enter(7000, [])).map((one) => [one.ProcNum, one.amount])).toEqual([[1, 4000]]);
});

test("two stored splits on a charge stay two: the last one takes the change", () => {
  const stored = storedSplits([
    { SplitNum: 1, SplitAmt: 10, PatNum: 1, ProcNum: 11 },
    { SplitNum: 2, SplitAmt: 5, PatNum: 1, ProcNum: 11 },
  ]);
  const amounts = (amount: number) =>
    payCharge(work(11, 38.8), amount, stored, lists).map((one) => [one.SplitNum, one.amount]);
  expect(amounts(1800)).toEqual([
    [1, 1000],
    [2, 800],
  ]);
  expect(amounts(1000)).toEqual([[1, 1000]]);
  // Less than the first one has: from the last one down to nothing, and then from the one before.
  expect(amounts(700)).toEqual([[1, 700]]);
  expect(amounts(0)).toEqual([]);
});

test("a split has what its charge has: planned work its own type, a plan's charge who pays the plan", () => {
  expect(splitOn(work(14, 200, {}, { ProcStatus: "TP" }), 100, lists)).toMatchObject({ ProcNum: 14, UnearnedType: 42 });
  const interest = ofPlan(21, 5, { PlanPart: "Interest", ProcNum: 11 });
  expect(splitOn(interest, 500, lists)).toMatchObject({ PatNum: 2, ProcNum: 0, PayPlanDebitType: "Interest" });
  expect(splitOn(interest, 500, listsOf({ prefs: { ...prefs, PayPlansVersion: "4" } })).PatNum).toBe(1);
  expect(isOn(splitOn(interest, 500, lists), ofPlan(21, 50))).toBe(false);
  expect(splitOn(adjusted(12, 5, { ProcNum: 11 }), 500, lists)).toMatchObject({ AdjNum: 12, ProcNum: 0 });
});

test("money on nothing stands by itself, and where it goes has a name", () => {
  const splits = propose({ amount: 8500, payer, charges: owed }, lists);
  expect(short(freeSplits(owed, splits))).toEqual([["unearned 41", 1900]]);
  expect(restName(payer, lists)).toBe("Unearned (Prepayment)");
  expect(restName(payer, byHand)).toBe("a split without a procedure for GRAY");
});

test("Edit Payment Split: what can't be", () => {
  const split = splitOn(work(11, 38.8), 1000, lists);
  const fault = (more: object, of = lists) => splitFault({ ...split, ...more }, owed, of);
  expect(fault({})).toBeUndefined();
  expect(fault({ UnearnedType: 41 })).toMatch(/^Cannot have an unallocated split/);
  expect(fault({ UnearnedType: 41, isEditAnyway: true })).toBeUndefined();
  expect(fault({ UnearnedType: 41 }, byHand)).toBeUndefined();
  expect(fault({ ProcNum: 14, UnearnedType: 42, PayPlanNum: 15 })).toMatch(/^Treatment planned unearned/);
  expect(fault({ AdjNum: 12 })).toMatch(/both a procedure and an adjustment/);
  expect(fault({ ProcNum: 0 })).toMatch(/^You must attach/);
  expect(fault({ ProcNum: 0, ProvNum: 0 }, byHand)).toBe("Please select an unearned type or a provider.");
});

test("payment plans as they are shown to choose, and on and off one", () => {
  const plan = {
    Type: "Patient" as const,
    PayPlanNum: 15,
    PatNum: 1,
    Date: "2026-02-10",
    IsClosed: false,
    TotalCost: 840,
  };
  const closed = { ...plan, PayPlanNum: 16, IsClosed: true };
  expect(planRows([plan, closed], lists)).toHaveLength(2);
  expect(planRows([plan, closed], lists, { activeOnly: true })).toMatchObject([
    { key: 15, date: "02/10/2026", category: "None", totalCost: 84000, isActive: true },
  ]);
  const split = splitOn(ofPlan(21, 50), 1000, lists);
  expect(onPlan(split, 15)).toMatchObject({ PayPlanChargeNum: 21, PayPlanDebitType: "Principal" });
  expect(onPlan(split, 0)).toMatchObject({ PayPlanNum: 0, PayPlanChargeNum: 0, PayPlanDebitType: "Unknown" });
});

test("split by hand over the family: each what they owe, the payer first and with what is left then", () => {
  const family = [
    { ...payer, owes: 2000 },
    { PatNum: 2, ClinicNum: 0, ProvNum: 92, owes: -500 },
    { PatNum: 3, ClinicNum: 0, ProvNum: 93, owes: 1500 },
  ];
  const parts = (amount: number) =>
    overFamily(amount, family, 0, byHand).map((one) => [one.PatNum, one.ProvNum, one.amount]);
  expect(parts(2500)).toEqual([
    [1, 91, 2000],
    [3, 93, 500],
  ]);
  expect(parts(5000)).toEqual([
    [1, 91, 3500],
    [3, 93, 1500],
  ]);
});

test("what a charge is, in the words of its work", () => {
  expect(typeText(work(11, 38.8), lists)).toBe("Made-up filling");
  expect(typeText(ofPlan(21, 50), lists)).toBe("Payment Plan Charge: Unattached");
  expect(typeText(ofPlan(21, 5, { PlanPart: "Interest" }), lists)).toBe("Payment Plan Charge: Interest");
});

test("the plans that a split can go on", () => {
  const free = { UnearnedType: 41, ProcNum: 0, AdjNum: 0 };
  const plan = { PayPlanNum: 15, PatNum: 1, Guarantor: 2, PayPlanDate: "2026-05-01", IsDynamic: true };
  const plans = [
    plan,
    plan,
    { ...plan, PayPlanNum: 14, PayPlanDate: "2026-02-10", IsDynamic: false, Guarantor: 7 },
    { ...plan, PayPlanNum: 13, PlanNum: 61 },
  ];
  const ahead = listsOf({ prefs: { RigorousAccounting: "0", DynamicPayPlanPrepaymentUnearnedType: "43" } });
  const found = (split: object, more: object = {}) => {
    const given = { lists: ahead, isPlannedWork: false, isOutside: false, family: new Set([1, 2]), ...more };
    const answer = plansFor({ ...free, ...split }, plans, given);
    return "refusal" in answer ? answer.refusal : answer.plans.map((one) => one.PayPlanNum);
  };
  // By date, each once, and none of insurance.
  expect(found({})).toEqual([14, 15]);
  // Of another family only what this one pays.
  expect(found({}, { isOutside: true })).toEqual([15]);
  expect(found({}, { isOutside: true, family: new Set([9]) })).toMatch(/with a guarantor in this family/);
  // Paid ahead for a plan: only on one that makes its charges itself.
  expect(found({ UnearnedType: 43 })).toEqual([15]);
  expect(found({ UnearnedType: 43, ProcNum: 11 })).toMatch(/^A payment plan prepayment cannot also/);
  expect(found({ ProcNum: 14, UnearnedType: 42 }, { isPlannedWork: true })).toMatch(/^Treatment planned unearned/);
});

test("a plan of another family shows what is known of it, and no amounts", () => {
  const plan = { PayPlanNum: 19, PatNum: 8, PayPlanDate: "2026-03-01", IsDynamic: true };
  expect(planRows([toChoose(plan, [])], lists)).toMatchObject([{ key: 19, totalCost: null, balance: null }]);
  const known = { Type: "Dynamic" as const, PayPlanNum: 19, PatNum: 8, Date: null, IsClosed: false, Balance: 5 };
  expect(toChoose(plan, [known])).toBe(known);
});
