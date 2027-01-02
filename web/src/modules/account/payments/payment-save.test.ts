// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { listsOf } from "../testing";
import {
  achAnswer,
  achStatus,
  afterPayment,
  balanceSaved,
  depositAccounts,
  type Fields,
  newFields,
  paymentBlocks,
  paymentBody,
  paymentFault,
  planOverpayment,
  storedFields,
  surchargeField,
  withRest,
} from "./payment-save";
import { propose, splitOn, storedSplits } from "./splits";
import { owed, payer, windowOf, work } from "./testing";

const today = "2026-12-31";
const prefs = { RigorousAccounting: "0", PrepaymentUnearnedType: "41" };
const lists = listsOf({ prefs });
const fields = (more: Partial<Fields> = {}): Fields => ({ ...newFields(today, lists, 0), amount: 5000, ...more });
const splits = propose({ amount: 5000, payer, charges: owed }, lists);

test("a new payment begins today with the first type", () => {
  expect(newFields(today, lists, 3)).toMatchObject({
    PayDate: today,
    PayType: 21,
    amount: 0,
    ClinicNum: 3,
    isTransfer: false,
  });
  expect(storedFields({ PayType: 0, PayAmt: 0, PayDate: today }).isTransfer).toBe(true);
});

test("what is left becomes Unearned; a transfer and too many splits stay as they are", () => {
  expect(withRest(fields({ amount: 6000 }), splits, payer, lists).at(-1)).toMatchObject({
    amount: 1000,
    UnearnedType: 41,
  });
  expect(withRest(fields(), splits, payer, lists)).toBe(splits);
  expect(withRest(fields({ amount: 100 }), splits, payer, lists)).toBe(splits);
  expect(withRest(fields({ amount: 0, isTransfer: true }), splits, payer, lists)).toBe(splits);
});

test("what has to be put right, in the words of Open PMS", () => {
  const fault = (more: Partial<Fields>, of = splits, by = lists) => paymentFault(fields(more), of, by, { today });
  expect(fault({})).toBeUndefined();
  expect(fault({ PayDate: "" })).toBe("Please fix data entry errors first.");
  expect(fault({ PayDate: "2027-01-01" })).toBe("Payment date cannot be in the future.");
  const later = listsOf({ prefs: { ...prefs, FutureTransDatesAllowed: "1" } });
  expect(fault({ PayDate: "2027-01-01" }, splits, later)).toBeUndefined();
  expect(fault({ isTransfer: true })).toBe("Amount must be zero for a transfer.");
  expect(fault({ amount: 0 }, [])).toBe("Please enter an amount or create payment splits.");
  expect(fault({ PayType: 0 })).toBe("A payment type must be selected.");
  expect(fault({ PayType: 0, amount: 0 })).toBe("A payment type must be selected.");
  // Where the practice wants to be asked, none is chosen at the beginning.
  expect(newFields(today, listsOf({ prefs: { PaymentsPromptForPayType: "1" } }), 0).PayType).toBe(0);
  expect(fault({ amount: 4000 })).toBe("Split totals must equal payment amount.");
  const free = splits.map((one) => ({ ...one, ProcNum: 0, AdjNum: 0 }));
  expect(fault({}, free)).toMatch(/^A procedure, adjustment, unearned type, or payment plan must be selected/);
  expect(fault({}, free, listsOf({ prefs: { RigorousAccounting: "1" } }))).toBeUndefined();
});

test("a new payment is sent without a number and without splits of nothing", () => {
  const nothing = splitOn(work(13, 12.85), 0, lists);
  const body = paymentBody(windowOf(), fields({ CheckNum: "1077" }), [...splits, nothing]);
  expect(body).toMatchObject({ PatNum: 1, PayDate: today, PayType: 21, PayAmt: 50, CheckNum: "1077", ClinicNum: 0 });
  expect(body).not.toHaveProperty("PayNum");
  expect(body.Splits).toEqual([
    expect.objectContaining({ PatNum: 1, SplitAmt: 38.8, ProcNum: 11, AdjNum: null, UnearnedType: null }),
    expect.objectContaining({ SplitAmt: 11.2, ProcNum: null, AdjNum: 12 }),
  ]);
  expect(body.Splits[0]).not.toHaveProperty("PayPlanDebitType");
});

test("a stored one names itself and each of its splits; a transfer has no type", () => {
  const Payment = { PayNum: 7, PatNum: 2, PayAmt: 10, PayType: 21, PayDate: today };
  const stored = storedSplits([
    { SplitNum: 70, SplitAmt: 10, PatNum: 1, ProcNum: 11, PayPlanNum: 15, PayPlanDebitType: "Principal" },
  ]);
  const body = paymentBody(windowOf({ Payment }), storedFields(Payment), stored);
  expect(body).toMatchObject({ PayNum: 7, PatNum: 2, PayAmt: 10 });
  expect(body.Splits[0]).toMatchObject({ SplitNum: 70, PayPlanNum: 15, PayPlanDebitType: "Principal" });
  expect(paymentBody(windowOf(), fields({ isTransfer: true, amount: 0 }), []).PayType).toBe(null);
});

test("the answer about a plan that is paid too much has a place of its own", () => {
  expect(planOverpayment("Principal")).toEqual({ PlanOverpayment: "Principal" });
  expect(planOverpayment("No")).toEqual({});
  expect(planOverpayment(undefined)).toEqual({});
});

const rights = (...lacking: string[]) => ({
  missing: (name: string) => (lacking.includes(name) ? { needs: name } : {}),
});
const blocksOf = (window: Parameters<typeof paymentBlocks>[0], ...lacking: string[]) =>
  paymentBlocks(window, rights(...lacking) as never, { today });

test("what can't be done with it", () => {
  const Payment = { PayNum: 7, PayAmt: 10, PayDate: today };
  const Splits = [{ SplitAmt: 10 }];
  const stored = windowOf({ Payment, Splits });
  expect(blocksOf(windowOf())).toMatchObject({ save: {}, delete: { why: "Save the payment first." } });
  expect(blocksOf(windowOf(), "PaymentCreate").save).toEqual({ needs: "PaymentCreate" });
  expect(Object.values(blocksOf(stored))).toEqual([{}, {}, {}, {}, {}, {}]);
  // With SplitCreatePastLockDate alone splits are added, and nothing else changes.
  const late = blocksOf(stored, "PaymentEdit");
  expect([late.addSplit, late.save, late.changeAmount, late.delete]).toEqual([
    {},
    {},
    { needs: "PaymentEdit" },
    { needs: "PaymentEdit" },
  ]);
  expect(blocksOf(stored, "PaymentEdit", "SplitCreatePastLockDate").save).toEqual({ needs: "PaymentEdit" });
  const deposited = blocksOf({ ...stored, Deposit: { DepositNum: 3, DateDeposit: today, Amount: 10 } });
  expect(deposited.changeAmount.why).toMatch(/on a deposit/);
  expect(deposited.delete.why).toBe("This payment is attached to a deposit. Not allowed to delete.");
  expect(blocksOf({ ...stored, Splits: [{ SplitAmt: -1 }] }).refund.why).toMatch(/negative splits/);
  expect(blocksOf({ ...stored, Splits: [{ SplitAmt: 1, PayPlanNum: 15 }] }).refund.why).toMatch(/payment plans/);
});

test("after this payment: what it takes off the family, and not what goes to somebody else", () => {
  const before = storedSplits([{ SplitAmt: 10, PatNum: 1 }]);
  const now = storedSplits([
    { SplitAmt: 85, PatNum: 1 },
    { SplitAmt: 20, PatNum: 9 },
  ]);
  expect(afterPayment({ BalTotal: 212.4, EstBal: 85 }, { before, now }, (one) => one.PatNum < 3)).toEqual({
    total: { before: 21240, after: 13740 },
    estimate: { before: 8500, after: 1000 },
  });
});

test("after a save the family's balance, when the account came with the answer", () => {
  const Body = { IsFamily: true, Aging: { EstBal: 12.5 } };
  const saved = (more: object) =>
    balanceSaved({ Screen: { Result: "There", Operation: "getAccountModule", Body, ...more } }, lists);
  expect(saved({})).toBe("=Est Bal is now 12.50.");
  expect(saved({ Result: "Failed" })).toBe("");
  expect(saved({ Body: { ...Body, IsFamily: false } })).toBe("");
  expect(balanceSaved({}, lists)).toBe("");
});

test("Surcharge Fee: with PayConnect where the clinic charges one; a card company's own stays", () => {
  const surcharging = listsOf({ Programs: [{ ProgramNum: 9, ProgName: "PayConnect", Enabled: true }] } as never);
  const property = (PropertyDesc: string, PropertyValue: string) => ({
    ProgramNum: 9,
    PropertyDesc,
    PropertyValue,
    ClinicNum: null,
  });
  const kind = "PayConnect2.0 Integration Type: 0 for normal, 1 for surcharge";
  const on = [property("Program Version", "2"), property(kind, "1")];
  const field = (...given: [Parameters<typeof surchargeField>[0], Partial<Fields>?, typeof on?]) =>
    surchargeField(given[0], fields(given[1]), surcharging, given[2] ?? []);
  expect(field(null)).toBeUndefined();
  expect(field(null, {}, on)).toEqual({ readOnly: false });
  expect(field(null, { isTransfer: true }, on)).toBeUndefined();
  expect(field({ MerchantFee: 2 })).toEqual({ readOnly: false });
  expect(field({ MerchantFee: 2, PaymentSource: "PayConnect" })).toEqual({ readOnly: true });
  expect(field({ MerchantFee: 2, PayNote: "Voided" })).toEqual({ readOnly: true });
});

test("the account, the recurring charge and Mark as Processed go out only where somebody chose them", () => {
  const window = windowOf();
  const plain = paymentBody(window, fields(), []);
  for (const name of ["DepositAccountNum", "IsRecurringCharge", "IsProcessed"]) expect(plain).not.toHaveProperty(name);
  const more = { depositAccount: 12, recurringCard: 8, recurringDay: "2026-12-15" };
  expect(paymentBody(window, fields(more), [])).toMatchObject({
    DepositAccountNum: 12,
    IsRecurringCharge: true,
    CreditCardNum: 8,
    RecurringChargeDate: "2026-12-15",
  });
  const Payment = { PayNum: 7, PayType: 1, PayAmt: 50, PayDate: today, ProcessStatus: "OnlinePending" as const };
  const online = windowOf({ Payment });
  expect(paymentBody(online, storedFields(Payment), [])).not.toHaveProperty("IsProcessed");
  expect(paymentBody(online, { ...storedFields(Payment), isProcessed: true }, [])).toMatchObject({ IsProcessed: true });
});

test("the accounts of a payment type, by the practice's list", () => {
  const books = {
    AccountingAutoPays: [{ PayType: 1, PickList: "12,,15" }],
    Accounts: [{ AccountNum: 12, Description: "Made-up bank" }],
  } as never;
  expect(depositAccounts(1, books).map((one) => one.text)).toEqual(["Made-up bank", "Account 15"]);
  expect(depositAccounts(2, books)).toEqual([]);
});

test("the ACH status of a payment with PaySimple, and what it says when it is asked", () => {
  const Programs = [{ ProgramNum: 3, ProgName: "PaySimple", Enabled: true }] as never;
  const withIt = listsOf({ Programs });
  const payment = { PaymentStatus: "PaySimpleAchPosted" as const, ExternalId: "x1" };
  expect(achStatus(payment, withIt)).toEqual({ text: "ACH status: Posted", canCheck: true });
  expect(achStatus({ ...payment, PaymentStatus: "PaySimpleAchFailed" }, withIt)?.canCheck).toBe(false);
  expect(achStatus(payment, listsOf())).toBeUndefined();
  expect(achStatus({ PaymentStatus: "None" }, withIt)).toBeUndefined();

  const asked = { PayNum: 7, Checked: true, PaymentStatusBefore: "PaySimpleAchPosted" };
  expect(achAnswer({ ...asked, PaymentStatus: "PaySimpleAchPosted" })).toBe(
    "PaySimple has no change for this payment.",
  );
  expect(achAnswer({ ...asked, PaymentStatus: "PaySimpleAchFailed", Problems: ["Made-up trouble."] })).toBe(
    "The payment's status changed from Posted to Failed. Made-up trouble.",
  );
  expect(achAnswer({ PayNum: 7, Checked: false, SkipReason: "Too old." })).toBe(
    "The payment was not checked: Too old.",
  );
});
