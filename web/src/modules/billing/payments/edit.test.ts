// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import * as edit from "./edit";
import { payment, settings } from "./invented";

const filled = (more: Partial<edit.Form> = {}, set = settings()): edit.Form => ({
  ...edit.emptyForm(set),
  carrier: "Sample Insurance",
  amount: "344",
  ...more,
});
const faultOf = (more: Partial<edit.Form>, set = settings()) =>
  edit.faultOf(filled(more, set), set, null)?.text ?? null;

test("a new payment is of today, with the first type unless staff choose it", () => {
  expect(edit.emptyForm(settings())).toMatchObject({ date: "12/31/2026", type: 61, group: 71, amount: "0.00" });
  expect(edit.emptyForm(settings({ isTypeLeftOpen: true })).type).toBeNull();
});

test("what has to be put right is said one after the other", () => {
  expect(faultOf({})).toBeNull();
  expect(faultOf({ date: "", carrier: "" })).toBe("Please enter a date.");
  expect(faultOf({ date: "01/05/2027" })).toBe("Payment date cannot be in the future.");
  expect(faultOf({ date: "01/05/2027" }, settings({ futureTransDatesAllowed: true }))).toBe(
    "Insurance Payment Date must not be a future date.",
  );
  expect(faultOf({ date: "01/05/2027" }, settings({ allowFutureInsPayments: true }))).toBeNull();
  expect(faultOf({ carrier: " " })).toBe("Please enter a carrier.");
  expect(faultOf({ amount: "" })).toMatch(/also when it is 0.00/);
  expect(edit.faultOf(filled({ amount: "x" }), settings(), null)?.field).toBe("amount");
  expect(faultOf({ type: null })).toBe("Payment type is required.");
  expect(faultOf({ type: 99 })).toMatch(/no longer exists/);
});

test("a deposit is made with the payment, but not for a type that is left out of them", () => {
  const set = settings({ isAutoDeposit: true });
  expect(faultOf({ depositDate: "" }, set)).toBe("Please enter a valid Auto Deposit Date.");
  expect(faultOf({ depositDate: "", type: 62 }, set)).toBeNull();
  expect(edit.createBody(filled({ depositBatch: "7" }, set), set, false)).toMatchObject({
    CheckAmt: 344,
    AutoDeposit: { DateDeposit: "2026-12-31", Batch: "7" },
  });
  expect(edit.createBody(filled({ type: 62 }, set), set, false)).not.toHaveProperty("AutoDeposit");
  expect(edit.permissionsOf(filled({}, set), set, null, true)).toEqual([
    { permission: "DepositSlips", day: "2026-12-31" },
    { permission: "InsPayCreate", day: "2026-12-31" },
  ]);
});

test("fields that the practice wants are named, those of a deposit only where it is shown", () => {
  const required = [
    { name: "CheckNumber", conditions: [] },
    { name: "BatchNumber", conditions: [] },
    { name: "CheckDate", conditions: ["BatchNumber"] },
    { name: "InsPayEditClinic", conditions: [] },
  ];
  expect(edit.missingOf(filled(), settings({ required }), null)).toEqual(["checkNum"]);
  const set = settings({ required, isAutoDeposit: true, hasClinics: true });
  expect(edit.missingOf(filled(), set, null)).toEqual(["checkNum", "depositBatch", "issued", "clinic"]);
});

test("a save has only what was changed", () => {
  const now = payment();
  const form = edit.formOf(now, settings());
  expect(edit.updateBody(form, settings(), now, false)).toBeNull();
  expect(edit.updateBody({ ...form, note: "Waits" }, settings(), now, false)).toEqual({ Note: "Waits" });
});

test("an amount that isn't the claims' is asked about, and makes a finished payment partial", () => {
  const done = payment({ TotalAttached: 540 }, { IsPartial: false });
  const form = edit.formOf(done, settings());
  expect(edit.amountQuestion(form, done)).toBeNull();
  const other = { ...form, amount: "500" };
  expect(edit.amountQuestion(other, done)).toMatch(/flagged as a partial payment/);
  expect(edit.updateBody(other, settings(), done, false)).toEqual({ CheckAmt: 500, IsPartial: true });
  expect(edit.amountQuestion(other, null)).toBeNull();
});

test("a payment's own deposit follows its amount", () => {
  const Deposit = {
    DepositNum: 5,
    DateDeposit: "2026-12-31",
    DepositAccountNum: 81,
    Amount: 540,
    Batch: "7",
    IsAuto: true,
  };
  const now = payment({ Deposit });
  const set = settings({ isAutoDeposit: true });
  const form = edit.formOf(now, set);
  expect(edit.updateBody(form, set, now, false)).toBeNull();
  expect(edit.updateBody({ ...form, amount: "500" }, set, now, false)).toEqual({
    CheckAmt: 500,
    AutoDeposit: { DateDeposit: "2026-12-31", Batch: "7", DepositAccountNum: 81 },
  });
});
