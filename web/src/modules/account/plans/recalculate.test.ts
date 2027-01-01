// SPDX-License-Identifier: AGPL-3.0-or-later
// Recalculate and the negative adjustment, on a made-up plan of 300.00 in three payments of 100.00; the amounts are worked out by hand.
import { describe, expect, test } from "vitest";
import { type Draft, type FixedTerms, takenOff } from "./fixed";
import { adjusted, adjustmentFault, balanceOf, interestLost, recalculated, recalculateFault } from "./recalculate";

const today = "2027-01-15";
const charge = (num: number, day: string, principal: number, interest = 0, more: Partial<Draft> = {}): Draft => ({
  ...{ num, day, principal, interest, Note: "", isDownPayment: false },
  ...more,
});
const three = [charge(1, "2027-01-01", 10000), charge(2, "2027-02-01", 10000), charge(3, "2027-03-01", 10000)];
const terms = (more: Partial<FixedTerms> = {}): FixedTerms => ({
  ...{ total: 30000, firstDay: "2027-01-01", downPayment: 0, APR: 0, interestFrom: null, count: 3, payment: 0 },
  frequency: "Monthly",
  ...more,
});
const paid = (amount: number, day = "2027-01-10") => [{ day, amount }];
const told = (all: readonly Draft[]) =>
  all
    .toSorted((one, other) => one.day.localeCompare(other.day) || other.num - one.num)
    .map((one) => [one.day, one.principal, one.interest, one.Note].filter((part) => part !== "").join(" "));
const prepay = { isPrepay: true, isInterestAnew: true };
const principal = { isPrepay: false, isInterestAnew: true };

describe("Recalculate", () => {
  test("paid as charged, it comes out as it was", () => {
    const now = recalculated(three, terms(), paid(10000), prepay, today);
    expect(told(now)).toEqual(told(three));
    // Those to come are new ones.
    expect(now.map((one) => one.num)).toEqual([1, -2, -3]);
  });
  test("a payment ahead pays the next charge, which stands there with nothing", () => {
    expect(told(recalculated(three, terms(), paid(20000), prepay, today))).toEqual([
      "2027-01-01 10000 0",
      "2027-01-15 10000 0 Recalculated based on prepayment",
      "2027-02-01 0 0 Prepaid",
      "2027-03-01 10000 0",
    ]);
  });
  test("more ahead than one charge: the last one is what is left, and the plan costs what it did", () => {
    const now = recalculated(three, terms(), paid(25000), prepay, today);
    expect(told(now).slice(2)).toEqual(["2027-02-01 0 0 Prepaid", "2027-03-01 5000 0"]);
    expect(now.reduce((all, one) => all + one.principal, 0)).toBe(30000);
  });
  test("more was paid than the principal that is left, while interest is open: no more principal is charged, and the interest stays", () => {
    const all = [
      charge(1, "2027-01-01", 10000),
      charge(2, "2027-02-01", 10000, 3000),
      charge(3, "2027-03-01", 10000, 3000),
    ];
    const kept = (isPrepay: boolean) =>
      told(recalculated(all, terms(), paid(35000), { isPrepay, isInterestAnew: false }, today)).slice(1);
    expect(kept(false)).toEqual(["2027-01-15 20000 0 Recalculated based on pay on principal", "2027-02-01 0 6000"]);
    expect(kept(true)).toEqual([
      "2027-01-15 20000 0 Recalculated based on prepayment",
      "2027-02-01 0 0 Prepaid",
      "2027-03-01 0 6000 Prepaid",
    ]);
    // Made anew, what is paid has none.
    expect(told(recalculated(all, terms(), paid(35000), principal, today)).slice(1)).toEqual([
      "2027-01-15 20000 0 Recalculated based on pay on principal",
    ]);
  });
  test("paid on principal, the charges to come stay as large and the plan ends sooner", () => {
    const now = recalculated(three, terms({ count: 0, payment: 10000 }), paid(20000), principal, today);
    expect(told(now)).toEqual([
      "2027-01-01 10000 0",
      "2027-01-15 10000 0 Recalculated based on pay on principal",
      "2027-02-01 10000 0",
    ]);
  });
  test("paid on principal with a number of payments, they stay as many and as large", () => {
    const now = recalculated(three, terms(), paid(15000), principal, today);
    expect(told(now).slice(1)).toEqual([
      "2027-01-15 5000 0 Recalculated based on pay on principal",
      "2027-02-01 10000 0",
      "2027-03-01 5000 0",
    ]);
  });
  test("all principal is due and less was paid than charged: the interest that is kept stays as it was", () => {
    const all = [charge(1, "2027-01-01", 30000), charge(2, "2027-02-01", 0, 3000), charge(3, "2027-03-01", 0, 3000)];
    for (const isPrepay of [true, false])
      expect(
        told(recalculated(all, terms({ APR: 12 }), paid(25000), { isPrepay, isInterestAnew: false }, today)).slice(1),
      ).toEqual(["2027-02-01 0 6000"]);
  });
  test("before the day from which the plan has interest none is charged, also when all principal is paid", () => {
    const all = [charge(1, "2027-01-01", 10000), charge(2, "2027-02-01", 10000), charge(3, "2027-04-01", 10000, 3000)];
    const now = recalculated(
      all,
      terms({ APR: 12, interestFrom: "2027-04-01" }),
      paid(30000),
      { isPrepay: false, isInterestAnew: false },
      today,
    );
    expect(told(now).slice(1)).toEqual(["2027-01-15 20000 0 Recalculated based on pay on principal"]);
  });
  test("interest that is kept and falls away is said, and only then", () => {
    const all = [charge(1, "2027-01-01", 10000), charge(2, "2027-02-01", 10000), charge(3, "2027-03-01", 10000, 3000)];
    const of = terms({ APR: 12, interestFrom: "2027-03-01" });
    const lost = (amount: number, isInterestAnew = false) =>
      interestLost(all, of, paid(amount), { isPrepay: false, isInterestAnew }, today);
    expect(lost(30000)).toBe(
      "$30.00 of interest was still to come. It falls away, because the plan now ends before its interest begins on 03/01/2027.",
    );
    expect(lost(30000, true)).toBeUndefined();
    expect(lost(10000)).toBeUndefined();
  });
  test("a down payment, and a charge of an earlier recalculation, are none of the payments that are counted", () => {
    const all = [
      charge(1, "2026-12-20", 5000, 0, { isDownPayment: true, Note: "Down Payment" }),
      charge(2, "2027-01-01", 10000),
      charge(3, "2027-01-05", 2000, 0, { Note: "Recalculated based on pay on principal" }),
      charge(4, "2027-02-01", 10000),
    ];
    const now = recalculated(all, terms({ total: 27000, count: 2 }), paid(17000), prepay, today);
    expect(told(now).slice(3)).toEqual(["2027-02-01 10000 0"]);
  });
  test("with the old interest it is shared among the charges to come", () => {
    const all = [
      charge(1, "2027-01-01", 10000, 300),
      charge(2, "2027-02-01", 10000, 200),
      charge(3, "2027-03-01", 10000, 101),
    ];
    const now = recalculated(all, terms({ APR: 12 }), paid(10300), { isPrepay: true, isInterestAnew: false }, today);
    // 200.00 and 3.01 in two payments of 101.51.
    expect(told(now).slice(1)).toEqual(["2027-02-01 10001 150", "2027-03-01 9999 151"]);
  });
  test("kept interest is shared in whole cents, and no more than there is", () => {
    const months = ["02", "03", "04", "05", "06", "07", "08", "09", "10", "11"];
    const all = [
      charge(1, "2027-01-01", 1000),
      ...months.map((month, at) => charge(at + 2, `2027-${month}-01`, 1000, at < 6 ? 1 : 0)),
    ];
    const of = terms({ total: 11000, APR: 1, count: 11 });
    const now = recalculated(all, of, paid(1000), { isPrepay: true, isInterestAnew: false }, today).slice(1);
    expect(now.map((one) => one.interest)).toEqual([1, 1, 1, 1, 1, 1, 0, 0, 0, 0]);
    expect(now.map((one) => one.principal)).toEqual([1000, 1000, 1000, 1000, 1000, 1000, 1001, 1001, 1001, 997]);
  });
  test("less was paid than was due: the next charge has the interest for that as well", () => {
    const all = [charge(1, "2027-01-01", 10000, 300), charge(2, "2027-02-01", 20000, 200)];
    const now = recalculated(all, terms({ APR: 12, count: 2 }), [], prepay, today);
    // 1 percent of 200.00 and of the 103.00 that are open.
    expect(told(now).slice(1)).toEqual(["2027-02-01 20000 303 Increased interest: $1.03"]);
  });
  test("what keeps it from being done", () => {
    expect(recalculateFault([], terms(), 0)).toBe("There is no payment plan to recalculate.");
    expect(recalculateFault(three, terms({ count: 0 }), 0)).toMatch(/^Please enter a term/);
    expect(recalculateFault(three, terms(), 30000)).toMatch(/has been completely paid/);
    expect(recalculateFault(three, terms(), 29999)).toBeUndefined();
  });
});

describe("the negative adjustment", () => {
  test("comes off the last charges first, each up to its principal", () => {
    expect(told(adjusted(three, 4000, today)).slice(2)).toEqual(["2027-03-01 10000 0", "2027-03-01 -4000 0"]);
    expect(told(adjusted(three, 13000, today)).slice(1)).toEqual([
      "2027-02-01 10000 0",
      "2027-02-01 -3000 0",
      "2027-03-01 10000 0",
      "2027-03-01 -10000 0",
    ]);
  });
  test("a second one leaves the first as it is where there is room, and goes on before it", () => {
    const first = adjusted(three, 4000, today);
    const both = adjusted(first, 8000, today);
    expect(both.filter((one) => one.principal < 0).map((one) => [one.day, one.principal])).toEqual([
      ["2027-03-01", -4000],
      ["2027-03-01", -6000],
      ["2027-02-01", -2000],
    ]);
  });
  test("a charge paid ahead but for a part of its interest is none, and keeps it", () => {
    const odd = charge(2, "2027-02-01", -50, 120);
    const now = adjusted([charge(1, "2027-01-01", 10000), odd, charge(3, "2027-03-01", 20050)], 4000, today);
    expect(now).toContain(odd);
    expect(takenOff(now)).toBe(-4000);
  });
  test("no more than is still to be paid, with the interest until today", () => {
    const all = [charge(1, "2027-01-01", 10000, 100), charge(2, "2027-02-01", 10000, 50)];
    const balance = balanceOf(all, 5000, today);
    expect(balance).toBe(15100);
    expect(adjustmentFault(15100, balance)).toBeUndefined();
    expect(adjustmentFault(15101, balance)).toMatch(/more than remaining balance due/);
    expect(adjustmentFault(0, balance)).toBe("Please enter a valid value.");
    expect(adjustmentFault(-1, balance)).toMatch(/^Please enter a positive value/);
  });
});
