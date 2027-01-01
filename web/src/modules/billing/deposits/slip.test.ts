// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import * as slip from "./slip";

const person = { PatNum: 440, LName: "Model", FName: "Carla", MiddleI: "", Preferred: "" };
const patient = (PayNum: number, PayAmt: number, CheckNum = "") => ({
  PayNum,
  PayAmt,
  CheckNum,
  PatNum: 440,
  PayDate: "2026-12-30",
});
const payments = (Payments = [patient(1, 60), patient(2, 88.5, "0937")]) =>
  slip.paymentsOf(
    {
      Payments,
      ClaimPayments: [{ ClaimPaymentNum: 1, CheckAmt: 1240, CarrierName: "Sample Insurance" }],
      People: [person],
    },
    ({ LName, FName }) => `${LName}, ${FName}`,
  );
const whole: slip.Whole = {
  Deposit: {
    DepositNum: 7,
    DateDeposit: "2026-12-30",
    Batch: "12",
    BankAccountInfo: "Sample Bank",
    Memo: "",
    Amount: 60,
  },
  Payments: [patient(1, 60)],
  ClaimPayments: [],
  IsDraft: false,
  TransactionNum: null,
  AccountNum: null,
  DeleteRefusal: null,
};

test("all are marked at first, and the sum follows the marks", () => {
  const all = payments();
  const marked = slip.marksFor(all);
  expect(slip.sumOf(all, marked)).toEqual({ count: 3, amount: 138_850 });
  expect(all.patient[0]?.from).toBe("Model, Carla");
  // The same number in the other list is another payment.
  const less = { ...marked, insurance: new Set<number>() };
  expect(slip.sumOf(all, less)).toEqual({ count: 2, amount: 14_850 });
  expect(slip.sumOf(all, null).count).toBe(3);
});

test("after Refresh what was taken out stays out, and a new one is marked", () => {
  const before = payments();
  const marked = { patient: new Set([2]), insurance: new Set([1]) };
  const now = payments([patient(1, 60), patient(2, 88.5), patient(3, 5)]);
  expect(slip.isOther(before, now)).toBe(true);
  expect(slip.isOther(before, payments())).toBe(false);
  expect([...slip.marksFor(now, { payments: before, marked }).patient]).toEqual([2, 3]);
});

test("a payment is found by a part of its check number or of its amount", () => {
  const rows = payments().patient;
  expect([...slip.foundIn(rows, { checkNum: "93", amount: "" })]).toEqual([2]);
  expect([...slip.foundIn(rows, { checkNum: "", amount: "60" })]).toEqual([1]);
  expect(slip.foundIn(rows, { checkNum: "", amount: "" }).size).toBe(0);
  expect(slip.foundIn(payments().insurance, { checkNum: "", amount: "1240" }).size).toBe(1);
});

test("a new one is saved with its payments, a stored one without", () => {
  const form = { ...slip.formOf(whole), account: 101 };
  const all = payments();
  const marked = { patient: new Set([2]), insurance: new Set<number>() };
  expect(slip.newBody(form, all, marked, "2026-12-31", { slip_full: "Yes" })).toEqual({
    DateDeposit: "2026-12-30",
    BankAccountInfo: "Sample Bank",
    Memo: "",
    Batch: "12",
    Payments: [{ PayNum: 2, PayAmt: 88.5 }],
    ClaimPayments: [],
    AccountNum: 101,
    Answers: { slip_full: "Yes" },
  });
  const stored = slip.storedBody({ ...form, memo: "Two bags" }, whole, "2026-12-31");
  expect(stored).toMatchObject({ DepositNum: 7, Memo: "Two bags" });
  expect(stored).not.toHaveProperty("Payments");
  expect(stored).not.toHaveProperty("AccountNum");
});

test("the accounts are those of the program's own accounting", () => {
  const prefs: Record<string, string> = { AccountingDepositAccounts: "101,,102,", AccountingIncomeAccount: "9" };
  const pref = (name: string) => prefs[name] ?? "";
  expect(slip.accountsOf(pref)).toEqual([101, 102]);
  expect(slip.accountsOf((name) => (name === "AccountingSoftware" ? "1" : pref(name)))).toEqual([]);
  expect(slip.accountsOf(() => "")).toEqual([]);
  expect(slip.deleteOff(whole)).toBeNull();
  expect(slip.deleteOff({ ...whole, DeleteRefusal: "Reconciled" })).toMatch(/reconciled/);
});

test("a payment whose patient's record is gone says so", () => {
  const { patient } = slip.paymentsOf(
    { Payments: [{ PayNum: 1, PatNum: 77, PayAmt: 5 }], ClaimPayments: [], People: [] },
    () => "",
  );
  expect(patient[0]?.from).toBe("No patient (77)");
});

test("the audit trail names the layout that the slip is printed on", () => {
  const layout = (SheetDefNum: number, Description: string, SheetType = "DepositSlip") => ({
    SheetDefNum,
    Description,
    SheetType,
  });
  const all = [layout(3, "Statement", "Statement"), layout(2, "second"), layout(1, "First")];
  expect(slip.slipEntry(all, "2026-12-31")).toEqual({ Kind: "Sheet", Date: "2026-12-31", SheetDefNum: 1 });
  expect(slip.slipEntry([], "2026-12-31")).toEqual({ Kind: "Sheet", Date: "2026-12-31", Name: "Deposit Slip" });
});
