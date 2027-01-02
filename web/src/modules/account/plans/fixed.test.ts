// SPDX-License-Identifier: AGPL-3.0-or-later
// The schedule of a fixed plan, against amounts worked out by hand with the formula of a loan.
import { describe, expect, test } from "vitest";
import { type FixedTerms, fixedBody, fixedFault, fixedOf, periodPayment, scheduleFault, scheduleOf } from "./fixed";
import { freshPlan } from "./testing";

const terms = (more: Partial<FixedTerms> = {}): FixedTerms => ({
  total: 60000,
  firstDay: "2027-02-01",
  downPayment: 0,
  APR: 0,
  interestFrom: null,
  count: 0,
  payment: 15000,
  frequency: "Monthly",
  ...more,
});
const told = (of: FixedTerms) =>
  scheduleOf(of, "2027-01-01")?.map((one) => [one.day, one.principal, one.interest].join(" "));

describe("the schedule", () => {
  test("a down payment today, then what is left", () => {
    expect(told(terms({ downPayment: 15000 }))).toEqual([
      "2027-01-01 15000 0",
      "2027-02-01 15000 0",
      "2027-03-01 15000 0",
      "2027-04-01 15000 0",
    ]);
  });
  test("from their number the payments are rounded up, and the last is the smaller", () => {
    const three = terms({ total: 10000, count: 3, payment: 0 });
    expect(periodPayment(three)).toBe(3334);
    expect(told(three)).toEqual(["2027-02-01 3334 0", "2027-03-01 3334 0", "2027-04-01 3332 0"]);
  });
  test("with interest: 1,000.00 at 12 percent in 3 months is 340.03 a month", () => {
    const loan = terms({ total: 100000, count: 3, payment: 0, APR: 12 });
    expect(periodPayment(loan)).toBe(34003);
    expect(told(loan)).toEqual(["2027-02-01 33003 1000", "2027-03-01 33333 670", "2027-04-01 33664 337"]);
  });
  test("interest counts from its day on", () => {
    const late = terms({ total: 30000, payment: 10100, APR: 12, interestFrom: "2027-03-01" });
    expect(told(late)?.slice(0, 2)).toEqual(["2027-02-01 10100 0", "2027-03-01 9901 199"]);
  });
  test("a payment that doesn't cover its interest never ends", () => {
    expect(scheduleOf(terms({ total: 1000000, payment: 1000, APR: 24 }), "2027-01-01")).toBeNull();
  });
  test("what has to be there first", () => {
    expect(scheduleFault(terms({ total: 0 }), false)).toBe("Please enter an amount first.");
    expect(scheduleFault(terms({ payment: 0 }), false)).toBe("Please enter a term or payment amount first.");
    expect(scheduleFault(terms({ downPayment: 70000 }), false)).toMatch(/^Down payment must be less/);
    expect(scheduleFault(terms(), false)).toBeUndefined();
  });
});

describe("a save", () => {
  const window = freshPlan({
    Type: "Insurance",
    PayPlan: { PayPlanNum: 7, PatNum: 1, PlanNum: 61, InsSubNum: 71, PayPlanDate: "2026-12-10", PayAmt: 50 },
    Charges: [
      { PayPlanChargeNum: 1, ChargeType: "Debit", ChargeDate: "2026-12-10", Principal: 20, IsDownPayment: true },
      { PayPlanChargeNum: 2, ChargeType: "Debit", ChargeDate: "2027-01-10", Principal: 80, Note: "A" },
      { PayPlanChargeNum: 3, ChargeType: "Credit", ChargeDate: "2026-12-10", Principal: 100 },
    ],
  });
  const at = { today: "2027-01-01", total: 0 };
  test("sends every charge, and no credit of an insurance plan", () => {
    const body = fixedBody(window, fixedOf(window, at));
    expect(body).toMatchObject({ PayPlanNum: 7, Guarantor: 0, PlanNum: 61, InsSubNum: 71, PayAmt: 50 });
    expect(body.Charges).toEqual([
      {
        PayPlanChargeNum: 1,
        ChargeType: "Debit",
        ChargeDate: "2026-12-10",
        Principal: 20,
        Interest: 0,
        IsDownPayment: true,
      },
      { PayPlanChargeNum: 2, ChargeType: "Debit", ChargeDate: "2027-01-10", Principal: 80, Interest: 0, Note: "A" },
    ]);
    expect(body).not.toHaveProperty("IsNewSchedule");
  });
  test("a plan with a number of payments and an amount keeps both, also after Clear", () => {
    const old = { ...window, PayPlan: { ...window.PayPlan, NumberOfPayments: 12, PayAmt: 30.21 } } as typeof window;
    const mine = fixedOf(old, at);
    expect(fixedBody(old, mine)).toMatchObject({ NumberOfPayments: 12, PayAmt: 30.21 });
    expect(fixedBody(old, { ...mine, charges: [], isNewSchedule: true })).toMatchObject({ PayAmt: 30.21 });
    // Clear, and a charge by hand.
    expect(fixedBody(old, { ...mine, isNewSchedule: true })).toMatchObject({ NumberOfPayments: 12, PayAmt: 30.21 });
  });
  test("a patient plan keeps its credits; work that isn't done has no day", () => {
    const Charges = [{ PayPlanChargeNum: 3, ChargeType: "Credit" as const, ChargeDate: "9999-12-31", ProcNum: 5 }];
    const old = { ...window, Type: "Patient" as const, Charges };
    const body = fixedBody(old, fixedOf(old, at));
    expect(body.Charges).toMatchObject([{ PayPlanChargeNum: 3, ChargeType: "Credit", ChargeDate: null, ProcNum: 5 }]);
    expect(body).not.toHaveProperty("CompletedAmt");
  });
  test("terms without a schedule, and a plan without its insurance, aren't saved", () => {
    const mine = fixedOf(window, at);
    const how = { isInsurance: true, today: at.today, mayBeLater: false };
    const changed = { ...mine, terms: { ...mine.terms, APR: 5 } };
    expect(fixedFault(changed, how)).toMatch(/^The terms were changed/);
    expect(fixedFault({ ...mine, PlanNum: 0 }, how)).toBe("An insurance plan must be selected.");
    expect(fixedFault({ ...mine, day: "2027-02-01" }, how)).toMatch(/cannot be set for the future/);
    expect(fixedFault(mine, how)).toBeUndefined();
  });
});
