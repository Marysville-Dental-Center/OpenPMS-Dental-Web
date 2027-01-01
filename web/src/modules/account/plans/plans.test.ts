// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, test } from "vitest";
import { adjusted, work } from "../payments/testing";
import { listsOf } from "../testing";
import {
  addableRows,
  completedOf,
  currentTotals,
  productionRows,
  scheduleRows,
  signatureText,
  storedItems,
  toCome,
} from "./plan-rows";
import {
  type Item,
  interestStart,
  newTerms,
  periodDay,
  planBody,
  principalOf,
  readCount,
  readRate,
  storedTerms,
  type Terms,
  templateQuestion,
  termsFaults,
  withTemplate,
} from "./terms";
import { storedPlan } from "./testing";

const today = "2027-01-01";
const item = (FKey: number, amount: number, more: Partial<Item> = {}): Item => ({
  LinkType: "Procedure",
  FKey,
  PayPlanLinkNum: 0,
  amount,
  only: null,
  ...more,
});
const terms = (more: Partial<Terms> = {}): Terms => ({ ...newTerms(today, 1), payment: 10_000, ...more });

describe("terms", () => {
  test("a new plan: today, monthly, a month from now", () => {
    expect(newTerms(today, 2)).toMatchObject({
      PayPlanDate: today,
      DatePayPlanStart: "2027-02-01",
      ChargeFrequency: "Monthly",
      planned: "AwaitComplete",
      Guarantor: 2,
    });
  });

  test("the days of the payments", () => {
    expect(periodDay("2027-01-31", 1, "Monthly")).toBe("2027-02-28");
    expect(periodDay("2027-01-10", 2, "Quarterly")).toBe("2027-07-10");
    expect(periodDay("2027-01-10", 1, "EveryOtherWeek")).toBe("2027-01-24");
    // The third Friday, and a fifth one, which is the fourth.
    expect(periodDay("2027-01-15", 1, "OrdinalWeekday")).toBe("2027-02-19");
    expect(periodDay("2027-01-29", 1, "OrdinalWeekday")).toBe("2027-02-26");
  });

  test.each<[string, Partial<Terms>, readonly Item[], Record<string, string>]>([
    ["Please enter a payment amount.", { payment: 0 }, [], {}],
    ["Please enter a term or payment amount first.", { payment: 0 }, [item(1, 5000)], {}],
    ["Payment plan date cannot be set for the future.", { PayPlanDate: "2027-01-02" }, [], {}],
    ["Please choose either Number of Payments or Payment Amt.", { NumberOfPayments: 3 }, [], {}],
    ["Down payment must be less than or equal to total amount.", { downPayment: 6000 }, [item(1, 5000)], {}],
    [
      "Payment plans with APR must be locked. Remove the APR or check the Locked box.",
      { APR: 5 },
      [],
      { PayPlanRequireLockForAPR: "1" },
    ],
  ])("%s", (fault, more, items, prefs) => {
    expect(termsFaults(terms(more), items, listsOf({ prefs }), { today })).toEqual([fault]);
  });
  test("nothing is wrong, and a later day where the practice allows it", () => {
    expect(termsFaults(terms(), [item(1, 5000)], listsOf(), { today })).toEqual([]);
    const later = terms({ PayPlanDate: "2027-01-02" });
    expect(termsFaults(later, [], listsOf({ prefs: { FutureTransDatesAllowed: "1" } }), { today })).toEqual([]);
  });

  test("a template puts its terms in place, but never a stored down payment", () => {
    const of = { PayPlanTemplateNum: 1, APR: 6, InterestDelay: 3, NumberOfPayments: 12, PayAmt: 0, DownPayment: 50 };
    const fresh = withTemplate(terms(), of);
    expect(fresh).toMatchObject({ APR: 6, NumberOfPayments: 12, payment: 0, downPayment: 5000 });
    expect(fresh.DateInterestStart).toBe("2027-05-01");
    expect(withTemplate(terms(), of, { isStored: true }).downPayment).toBe(0);
    expect(templateQuestion(terms(), of, true)).toMatch(/^You cannot change the downpayment/);
    expect(templateQuestion(terms(), of, false)).toBeUndefined();
  });

  test("numbers that are typed", () => {
    expect([readCount(""), readCount(" 12 "), readCount("1.5"), readCount("-1")]).toEqual([0, 12, null, null]);
    expect([readRate("18"), readRate("4.25%"), readRate(""), readRate("x"), readRate("101")]).toEqual([
      18,
      4.25,
      0,
      null,
      null,
    ]);
  });

  test("what a save sends: either the amount or the number, and all production", () => {
    const items = [item(1, 30_000, { PayPlanLinkNum: 9 }), item(2, 5000, { only: 2000 })];
    expect(principalOf(items)).toBe(32_000);
    const body = planBody({ PatNum: 1 }, terms(), items);
    expect(body).toMatchObject({ PatNum: 1, PayAmt: 100, DownPayment: 0 });
    expect(body).not.toHaveProperty("PayPlanNum");
    expect(body).not.toHaveProperty("NumberOfPayments");
    expect(body.Links).toEqual([
      { PayPlanLinkNum: 9, LinkType: "Procedure", FKey: 1, AmountOverride: 0 },
      { LinkType: "Procedure", FKey: 2, AmountOverride: 20 },
    ]);
    const counted = planBody({ PatNum: 1 }, terms({ payment: 0, NumberOfPayments: 4 }), items);
    expect(counted.NumberOfPayments).toBe(4);
    expect(counted).not.toHaveProperty("PayAmt");
    const { PayPlan } = storedPlan();
    if (!PayPlan) throw new Error();
    expect(planBody({ PatNum: 3, stored: PayPlan }, storedTerms(PayPlan), [])).toMatchObject({
      PayPlanNum: 7,
      PatNum: 1,
      PayPlanDate: "2026-12-10",
      DatePayPlanStart: "2026-12-20",
      PayAmt: 100,
      Links: [],
    });
  });
});

test("no interest for the first payments: the day follows from the first one, also when that changes later", () => {
  const terms = { ...newTerms(today, 1), DatePayPlanStart: "2027-02-15", APR: 12 };
  expect(interestStart(terms)).toBe(null);
  expect(interestStart({ ...terms, interestDelay: 3 })).toBe("2027-05-15");
  expect(interestStart({ ...terms, interestDelay: 2, ChargeFrequency: "Weekly" })).toBe("2027-03-01");
  expect(interestStart({ ...terms, DateInterestStart: "2027-04-01" })).toBe("2027-04-01");
  expect(planBody({ PatNum: 1 }, { ...terms, interestDelay: 1 }, [])).toMatchObject({
    DateInterestStart: "2027-03-15",
  });
});

describe("the schedule", () => {
  const lists = listsOf();
  test("each charge, each payment in a row of its own, and the running balance", () => {
    const rows = scheduleRows(storedPlan(), lists, { today });
    expect(
      rows.map(({ description, due, payment, balance, isToCome }) => [description, due, payment, balance, isToCome]),
    ).toEqual([
      ["Charge 1 of 3", 10_000, 0, 10_000, false],
      ["Payment", 0, 10_000, 0, false],
      ["Charge 2 of 3", 10_000, 0, 10_000, true],
      ["Charge 3 of 3", 10_000, 0, 20_000, true],
    ]);
    expect(currentTotals(rows)).toEqual({ principal: 10_000, interest: 0, due: 10_000, payment: 10_000, balance: 0 });
    expect(toCome(rows)).toHaveLength(2);
    // A payment names the first one, so that one can't be changed any more.
    expect(rows.map((one) => one.isNamed)).toEqual([true, false, false, false]);
  });

  test("a down payment isn't counted, a credit is no charge, and money on no charge has its own row", () => {
    const Charges = [
      { PayPlanChargeNum: 70, ChargeDate: "2026-12-10", Principal: 50, Interest: 0, IsDownPayment: true },
      { PayPlanChargeNum: 71, ChargeDate: "2026-12-20", Principal: 100, Interest: 2 },
      { PayPlanChargeNum: 72, ChargeDate: "2026-12-10", Principal: 300, ChargeType: "Credit" as const },
    ];
    const Splits = [{ SplitNum: 5, SplitAmt: 30, DatePay: "2026-12-12", PayPlanChargeNum: null }];
    const rows = scheduleRows(storedPlan({ Charges, Splits, Projected: [] }), lists, { today });
    expect(rows.map((one) => [one.description, one.balance])).toEqual([
      ["Down Payment", 5000],
      ["Payment", 2000],
      ["Charge 1 of 1", 12_200],
    ]);
  });

  test("a payment is one row, whatever charges its splits name, in the words of the account", () => {
    const Splits = [
      { SplitNum: 5, PayNum: 9, SplitAmt: 60, DatePay: "2026-12-22", PayPlanChargeNum: 71 },
      { SplitNum: 6, PayNum: 9, SplitAmt: 15, DatePay: "2026-12-22", PayPlanChargeNum: null },
      { SplitNum: 7, PayNum: 10, SplitAmt: -5, DatePay: "2026-12-24", PayPlanChargeNum: 71 },
    ];
    const Payments = [{ PayNum: 9, PayType: null, CheckNum: "1077", PayAmt: 100 }];
    const Charges = [{ PayPlanChargeNum: 71, ChargeDate: "2026-12-20", Principal: 100 }];
    const rows = scheduleRows(storedPlan({ Charges, Splits, Payments, Projected: [] }), lists, { today });
    expect(rows.map((one) => [one.description, one.payment, one.balance])).toEqual([
      ["Charge 1 of 1", 0, 10_000],
      ["#1077 100.00 (split)", 7500, 2500],
      ["Payment", -500, 3000],
    ]);
  });

  test("charges of one day are one row, or each by itself with its code", () => {
    const both = [
      { PayPlanChargeNum: 71, ChargeDate: "2026-12-20", Principal: 60, LinkType: "Procedure" as const, FKey: 11 },
      { PayPlanChargeNum: 72, ChargeDate: "2026-12-20", Principal: 40, LinkType: "Procedure" as const, FKey: 12 },
    ];
    const window = storedPlan({ Charges: both, Projected: [], Splits: [] });
    const [one, ...none] = scheduleRows(window, lists, { today });
    expect(none).toEqual([]);
    expect(one).toMatchObject({ due: 10_000, PayPlanChargeNums: [71, 72] });
    const each = scheduleRows(window, lists, { today, isUngrouped: true });
    expect(each.map((row) => [row.description, row.due])).toEqual([
      ["Charge 1 of 1 · EX001", 6000],
      ["Charge 1 of 1", 4000],
    ]);
  });

  test("a payment leads to itself, one of insurance to its claim", () => {
    const Splits = [{ SplitNum: 5, PayNum: 9, SplitAmt: 60, DatePay: "2026-12-22" }];
    const one = { ClaimPaymentNum: 3, ProvNum: null, InsPayAmt: 20, PayType: null, CheckNum: null, CheckAmt: null };
    const InsurancePayments = [{ ...one, ClaimNum: 14, DateCP: "2026-12-23" }];
    const rows = scheduleRows(storedPlan({ Charges: [], Projected: [], Splits, InsurancePayments }), lists, { today });
    expect(rows.map((row) => row.address)).toEqual(["/payments/9", "/claims/14"]);
  });

  test("Tx Completed Amount: what is done, and planned work where the plan takes it for done", () => {
    const row = (FKey: number, status: string) =>
      ({ key: `Procedure ${FKey}`, status }) as Parameters<typeof completedOf>[0][number];
    const item = (FKey: number, only: number | null = null) =>
      ({ LinkType: "Procedure", FKey, PayPlanLinkNum: 0, amount: 10_000, only }) as const;
    const rows = [row(1, "Completed"), row(2, "Treatment Planned"), row(3, "Completed")];
    // The third is not on the plan.
    expect(completedOf(rows, [item(1, 4000), item(2)], "AwaitComplete")).toBe(4000);
    expect(completedOf(rows, [item(1, 4000), item(2)], "TreatAsComplete")).toBe(14_000);
  });

  test("the signature", () => {
    const state = { IsSigned: true, Valid: true, KeyText: "" };
    expect(signatureText(state)).toBe("Signed");
    expect(signatureText({ ...state, Valid: false })).toBe("Signature no longer valid");
    expect(signatureText(null)).toBe("Not signed");
  });
});

describe("production", () => {
  const lists = listsOf();
  test("what is on the plan", () => {
    const window = storedPlan();
    expect(productionRows(window, lists)).toMatchObject([
      { key: "Procedure 11", text: "EX001 · #19-Filling", status: "Completed", provider: "GRAY", original: 30_000 },
    ]);
    expect(storedItems(window)).toEqual([item(11, 30_000, { PayPlanLinkNum: 70 })]);
  });
  test("what can be added: the patient's own, with something left, planned work with its tax", () => {
    const charges = [
      work(11, 38.8),
      work(12, 0),
      work(13, 20, { PatNum: 2 }),
      work(14, 200, { Date: null }, { ProcStatus: "TP", Tax: 10 }),
      adjusted(15, 14.35),
      adjusted(16, -5),
    ];
    const rows = addableRows(1, charges, new Set(["Procedure 11"]), lists);
    expect(rows.map((one) => [one.key, one.status, one.item.amount])).toEqual([
      ["Procedure 14", "Treatment Planned", 21_000],
      ["Adjustment 15", "Adjustment", 1435],
    ]);
  });
});
