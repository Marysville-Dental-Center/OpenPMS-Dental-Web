// SPDX-License-Identifier: AGPL-3.0-or-later
// Invented plans: each as the server has worked it out. What the page adds are the words.
import { expect, test } from "vitest";
import { listsOf } from "../testing";
import { partlyPaid } from "./charge";
import type { PlanRow } from "./plan-rows";
import {
  leftOnCharge,
  moveWords,
  openInstallments,
  openPart,
  overdueText,
  paidAheadText,
  paidOn,
  type Standing,
  sharesOf,
  stateOf,
} from "./standing";

type Installment = Standing["Installments"][number];
const day = (on: string | null, paid: number, more: Partial<Installment> = {}): Installment => ({
  ...{ Date: on, IsDownPayment: false, IsToCome: false, Owed: 100, OwedInterest: 0 },
  ...{ Paid: paid, InterestPaid: 0, Left: 100 - paid, Charges: [] },
  ...more,
});
const charge = (PayPlanChargeNum: number, Paid: number, Left: number, InterestLeft = 0) => ({
  ...{ PayPlanChargeNum, ProvNum: 91, ClinicNum: null, Paid, Left, InterestLeft, ToMove: 0 },
});
const plan = (Installments: Installment[], more: Partial<Standing> = {}): Standing => ({
  ...{ PayPlanNum: 7, DateAsOf: "2027-01-01", Due: 0, PaidAhead: 0, Prepaid: 0, Remaining: 0, OverdueSince: null },
  ...{ AboveCharged: 0, ToMove: 0, Installments },
  ...more,
});
const coming = (on: string | null, paid: number) => day(on, paid, { IsToCome: true });

test("paid ahead names the days that it covers", () => {
  const ahead = (PaidAhead: number, ...all: Installment[]) => paidAheadText(plan(all, { PaidAhead }));
  expect(ahead(0, coming("2027-02-01", 0))).toBe("");
  expect(ahead(150)).toBe("Paid ahead: $150.00");
  expect(ahead(150, coming("2027-02-01", 100), coming("2027-03-01", 50))).toBe(
    "Paid ahead: $150.00. Covers 02/01/2027 and $50.00 of 03/01/2027.",
  );
  expect(ahead(50, coming("2027-02-01", 50))).toBe("Paid ahead: $50.00. Covers $50.00 of 02/01/2027.");
  const three = [coming("2027-02-01", 100), coming("2027-03-01", 100), coming("2027-04-01", 100)];
  expect(ahead(350, ...three, coming("2027-05-01", 50))).toBe(
    "Paid ahead: $350.00. Covers the installments until 04/01/2027 and $50.00 of 05/01/2027.",
  );
  // Planned work has no day yet.
  expect(ahead(100, coming(null, 100))).toBe("Paid ahead: $100.00");
});

test("what is open, and since when something is overdue", () => {
  const standing = plan(
    [day("2026-11-01", 100), day("2026-12-01", 40), day("2027-01-01", 0), coming("2027-02-01", 0)],
    { OverdueSince: "2026-12-01" },
  );
  expect(overdueText(standing)).toBe("Overdue since 12/01/2026");
  expect(openInstallments(standing).map(({ day, left }) => [day, left])).toEqual([
    ["12/01/2026", 6000],
    ["01/01/2027", 10000],
  ]);
  expect(overdueText(plan([]))).toBe("");
});

test("a charge by its own share of the day: paid in full it stays, paid in part it is asked about, open it goes", () => {
  const standing = plan([day("2026-12-01", 80, { Charges: [charge(1, 60, 0), charge(2, 20, 20), charge(3, 0, 0)] })]);
  const charges = [
    { PayPlanChargeNum: 1, Principal: 60, Interest: 0 },
    { PayPlanChargeNum: 2, Principal: 35, Interest: 5 },
  ];
  expect(charges.map((one) => paidOn(standing, one))).toEqual([
    { paid: 6000, isWhole: true },
    { paid: 2000, isWhole: false },
  ]);
  expect(openPart(standing, [1, 2], charges)).toEqual({ numbers: [2], paid: 2000 });
  // Something was taken off it: with less it is paid all the same.
  const lowered = plan([day("2026-12-01", 80, { Left: 0, Charges: [charge(1, 80, 0)] })]);
  expect(paidOn(lowered, { PayPlanChargeNum: 1, Principal: 100, Interest: 0 }).isWhole).toBe(true);
});

test("what a payment should still put on a charge, its interest apart", () => {
  const standing = plan([day("2026-12-01", 0, { Charges: [charge(1, 0, 100, 10)] })]);
  expect(leftOnCharge(standing, 1, "Interest")).toBe(1000);
  expect(leftOnCharge(standing, 1, "Principal")).toBe(9000);
  expect(leftOnCharge(standing, 2, "Principal")).toBeUndefined();
});

test("the state of a row", () => {
  const standing = plan([
    day("2026-12-01", 100, { Charges: [charge(1, 60, 0), charge(2, 40, 0)] }),
    day("2027-01-01", 50, { Charges: [charge(3, 50, 10), charge(4, 0, 40)] }),
    coming("2027-02-01", 100),
    coming("2027-03-01", 0),
  ]);
  const row = (at: string, PayPlanChargeNums: number[], due = 10000, isToCome = false) =>
    ({ day: at, due, isToCome, isPayment: false, PayPlanChargeNums }) as unknown as PlanRow;
  expect(stateOf(standing, row("2026-12-01", [1, 2]))).toBe("Paid");
  expect(stateOf(standing, row("2027-01-01", [3, 4]))).toBe("$50.00 paid, $50.00 left");
  expect(stateOf(standing, row("2027-02-01", [], 10000, true))).toBe("Paid ahead");
  expect(stateOf(standing, row("2027-03-01", [], 10000, true))).toBe("");
  const alone = { isUngrouped: true };
  expect(stateOf(standing, row("2027-01-01", [3], 6000), alone)).toBe("$50.00 paid, $10.00 left");
  expect(stateOf(standing, row("2027-01-01", [4], 4000), alone)).toBe("");
  // Its day was changed on the screen.
  expect(stateOf(standing, row("2026-12-01", [9]))).toBe("");
});

test("money that was entered for another one: whose it is", () => {
  const Providers = [91, 92, 93].map((ProvNum, at) => ({ ProvNum, Abbr: `DR${"ABC"[at]}` }));
  const Clinics = [
    { ClinicNum: 3, Abbr: "North" },
    { ClinicNum: 4, Abbr: "South" },
  ];
  const lists = listsOf({ Providers, Clinics } as never);
  const split = (SplitAmt: number, ProvNum: number, ClinicNum: number | null = null) => ({
    ...{ PatNum: 1, SplitAmt, ProvNum, ClinicNum },
  });
  const words = (...all: ReturnType<typeof split>[]) => moveWords(8000, sharesOf(all), lists);
  expect(words(split(-50, 91), split(-30, 91), split(80, 92))).toEqual({
    text: "$80.00 was entered for DRA and belongs to DRB.",
    button: "Move to DRB",
  });
  expect(words(split(-80, 91, 3), split(80, 91, 4))).toEqual({
    text: "$80.00 was entered for North and belongs to South.",
    button: "Move to South",
  });
  expect(words(split(-80, 91), split(50, 92), split(30, 93))).toEqual({
    text: "$80.00 was entered for DRA and belongs to others.",
    button: "Move It",
  });
  expect(moveWords(8000, undefined, lists).button).toBe("Move It");
});

test("of the charges that stayed, those that are paid in part wait for an answer", () => {
  const stayed = [
    { PayPlanChargeNum: 1, Reason: "HasPayments", Covered: 100 },
    { PayPlanChargeNum: 2, Reason: "HasPayments", Covered: 50 },
    { PayPlanChargeNum: 3, Reason: "DownPayment" },
  ] as const;
  const charges = [1, 2, 3].map((PayPlanChargeNum) => ({ PayPlanChargeNum, due: 10000 }));
  expect(partlyPaid([...stayed], charges)).toEqual({ numbers: [2], paid: 5000 });
  // An older server doesn't say how much is paid.
  expect(partlyPaid([{ PayPlanChargeNum: 2, Reason: "HasPayments" }], charges).numbers).toEqual([]);
});
