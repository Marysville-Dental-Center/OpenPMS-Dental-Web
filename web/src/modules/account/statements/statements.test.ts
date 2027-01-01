// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, test } from "vitest";
import type { Entry } from "../entry-words";
import { claim, day, entry, listsOf, payment, procedure } from "../testing";
import {
  type About,
  customBody,
  invoiceBody,
  limitedBody,
  proceduresOfToday,
  selectable,
  statementBody,
  transactionTypes,
} from "./make";
import {
  emailBody,
  emailFault,
  periodEdit,
  periods,
  statementFault,
  statementUpdate,
  updateBody,
  withBox,
} from "./options";

const about: About = { PatNum: 1, guarantor: 2, today: day, balance: 100, isByServiceDate: false };
const body = (kind: Parameters<typeof statementBody>[0], more: Partial<About> = {}, prefs = {}) =>
  statementBody(kind, { ...about, ...more }, listsOf({ prefs }));
const insPayment = (ClaimNum: number, ProcNums: number[]): Entry =>
  entry("InsPayment", { Credit: 50, ProcNums, InsPayment: { ClaimNum } } as Partial<Entry>);
const adjustment = (AdjNum: number, more: Partial<Entry> = {}): Entry =>
  entry("Adjustment", { Charge: 5, Adjustment: { AdjNum, AdjType: 31 }, ...more } as Partial<Entry>);
const planRow = (more: Partial<Entry>): Entry =>
  entry("PayPlanCharge", { PayPlan: { PayPlanNum: 15, PayPlanChargeNum: 16 }, ...more } as Partial<Entry>);

describe("what each kind is made with", () => {
  test("the button: the guarantor's, from the day the practice says, or since something is owed", () => {
    expect(body("statement", {}, { BillingDefaultsLastDays: "45" })).toMatchObject({
      PatNum: 2,
      Mode_: "InPerson",
      IsSent: true,
      DateRangeFrom: "2027-01-23",
      DateRangeTo: day,
    });
    expect(body("statement", {}, { BillingDefaultsLastDays: "0" }).DateRangeFrom).toBe(null);
    const dated = body("statement", { from: "2027-02-01" }, { BillingShowTransSinceBalZero: "1" });
    expect(dated.DateRangeFrom).toBe("2027-02-01");
    const since = body("statement", {}, { BillingShowTransSinceBalZero: "1" });
    expect(since).toMatchObject({ IsSinceBalZero: true });
    expect(since).not.toHaveProperty("DateRangeFrom");
  });

  test("walkout and receipt: today of the patient; e-mail: the family; more options: not sent", () => {
    const ofToday = { PatNum: 1, DateRangeFrom: day, DateRangeTo: day, HidePayment: true };
    expect(body("walkout")).toMatchObject({ ...ofToday, IsReceipt: false });
    expect(body("receipt")).toMatchObject({ ...ofToday, IsReceipt: true, SinglePatient: true, Intermingled: false });
    const mixed = body("receipt", {}, { IntermingleFamilyDefault: "1" });
    expect(mixed).toMatchObject({ SinglePatient: false, Intermingled: true });
    expect(body("email")).toMatchObject({ PatNum: 2, Mode_: "Email", IsSent: true, DateRangeFrom: null });
    const options = body("more-options", { isByServiceDate: true });
    expect(options).toMatchObject({ PatNum: 1, IsSent: false, IsServiceDateView: true });
    const since = body("more-options", { from: day }, { BillingShowTransSinceBalZero: "1" });
    expect(since).toMatchObject({ ShowTransSinceBalZero: true, IsSinceBalZero: true });
    expect(since).not.toHaveProperty("DateRangeFrom");
  });
});

describe("an invoice", () => {
  const made = (selected: Entry[], shown: Entry[] = []) => invoiceBody(selected, shown, about, listsOf());
  test("of what is selected, else of today", () => {
    expect(made([procedure(1), adjustment(2), planRow({ Charge: 70 })])).toEqual({
      body: { PatNum: 1, ProcNums: [1], AdjNums: [2], PayPlanChargeNums: [16] },
    });
    const earlier = procedure(3, {}, { Date: "2027-03-01" });
    const invoiced = procedure(4, { StatementNum: 9 });
    expect(made([], [procedure(1), earlier, invoiced, payment(5)])).toMatchObject({ body: { ProcNums: [1] } });
  });
  const wanted = "You can only select procedures, payment plan charges or adjustments";
  test.each([
    ["Please select procedures, adjustments or payment plan charges first.", []],
    [`${wanted}.`, [payment(5)]],
    ["You can only select payment plan Charges.", [planRow({ Credit: 70 })]],
    ["Selected procedure(s) are already attached to an invoice.", [procedure(1, { StatementNum: 9 })]],
    [`${wanted} for the current patient on an invoice.`, [procedure(1, {}, { PatNum: 3 })]],
    ["Adjustments cannot be made for future dates", [adjustment(2, { Date: "2027-03-10" })]],
  ])("%s", (refusal, selected) => expect(made(selected)).toEqual({ refusal }));
});

describe("a limited statement", () => {
  const made = (selected: Entry[], shown: Entry[] = [], prefs = {}) =>
    limitedBody(selected, shown, about, listsOf({ prefs }));
  test("leaves a claim out, and goes to the one whose rows they are, else to the guarantor", () => {
    expect(made([procedure(1), claim(4), insPayment(4, [1]), payment(5)])).toMatchObject({
      body: { PatNum: 1, PatNums: [1], ProcNums: [1], PayNums: [5], ClaimNums: [4] },
    });
    const ofBen = procedure(2, {}, { PatNum: 3 });
    expect(made([ofBen])).toMatchObject({ body: { PatNum: 3 } });
    expect(made([procedure(1), ofBen])).toMatchObject({ body: { PatNum: 2, PatNums: [1, 3] } });
    expect(made([], [procedure(1), payment(5)])).toMatchObject({ body: { ProcNums: [1], PayNums: [] } });
  });
  test("what it refuses", () => {
    const first = { refusal: "Please select procedures, adjustments, payments, or claims first." };
    expect(made([])).toEqual(first);
    expect(made([claim(4)])).toEqual(first);
    const only = { refusal: "You can only select procedures, adjustments, payments, or claims." };
    expect(made([entry("Statement", { Statement: { StatementNum: 5 } } as Partial<Entry>)])).toEqual(only);
    expect(made([procedure(1), planRow({ Credit: 70 })], [], { PayPlansVersion: "2" })).toEqual(only);
    const lone = { refusal: "You can only select claim payments for the selected procedures." };
    expect(made([insPayment(4, [1])])).toEqual(lone);
  });
  test("chosen by hand: its scope, its rows, and whose it is", () => {
    const choose = (chosen: Entry[], superHead?: number) =>
      customBody(chosen, about, { family: new Set([1, 2]), superHead });
    const none = "Please select procedures, adjustments, payments, or claim payments first.";
    expect(choose([])).toEqual({ refusal: none });
    expect(choose([procedure(1)])).toMatchObject({ body: { PatNum: 1, LimitedCustomFamily: "Family" } });
    expect(choose([procedure(1, {}, { PatNum: 2 })])).toMatchObject({
      body: { PatNum: 2, LimitedCustomFamily: "Patient" },
    });
    const ofBoth = choose([procedure(1), procedure(2, {}, { PatNum: 2 })]);
    expect(ofBoth).toMatchObject({ body: { PatNum: 2, LimitedCustomFamily: "Family" } });
    expect(choose([procedure(1, {}, { PatNum: 8 })], 7)).toMatchObject({
      body: { PatNum: 7, SuperFamily: 7, LimitedCustomFamily: "SuperFamily" },
    });
  });
  test("what can be ticked", () => {
    const earlier = payment(5, {}, { Date: "2027-03-01" });
    const all = [procedure(1), claim(4), earlier, adjustment(2, { PatNum: 3 })];
    const types = new Set(transactionTypes);
    expect(selectable(all, { types, people: new Set([1, 3]) })).toHaveLength(3);
    expect(selectable(all, { types, people: new Set([1]), from: day })).toEqual([all[0]]);
    expect(selectable(all, { types: new Set(["Payment"] as const), people: new Set([1]) })).toEqual([earlier]);
    expect(proceduresOfToday(all, 1, day)).toEqual([all[0]]);
  });
});

describe("its panel", () => {
  test("periods, and boxes of which one takes the other away", () => {
    const from = periods.map((one) => periodEdit(one, day).DateRangeFrom);
    expect(from).toEqual([day, "2027-01-23", "2026-12-09", null]);
    expect(periodEdit({ days: 0 }, day).ShowTransSinceBalZero).toBe(false);
    expect(withBox({ Intermingled: true }, "SinglePatient", true)).toEqual({
      Intermingled: false,
      SinglePatient: true,
    });
    expect(withBox({ Intermingled: true }, "SinglePatient", false)).toEqual({
      Intermingled: true,
      SinglePatient: false,
    });
  });
  test("only what was changed is sent", () => {
    const stored = { StatementNum: 5, Note: "", IsSent: false, DateSent: day };
    expect(statementUpdate(stored, { Note: "", IsSent: false })).toBeUndefined();
    expect(statementUpdate(stored, { Note: "Thank you", IsSent: true })).toEqual({ Note: "Thank you", IsSent: true });
    expect(statementFault({ DateSent: null })).toBe("Please enter a Date.");
    expect(statementFault({})).toBeUndefined();
  });
  test("since zero balance: the API works out the first day at each save, but not for an invoice", () => {
    const now = { ShowTransSinceBalZero: true };
    expect(updateBody(now, { Note: "Hello", DateRangeFrom: day })).toEqual({ Note: "Hello", IsSinceBalZero: true });
    expect(updateBody({ ...now, IsInvoice: true }, { Note: "Hello" })).toEqual({ Note: "Hello" });
    expect(updateBody({}, { DateRangeFrom: day })).toEqual({ DateRangeFrom: day });
  });
  test("an e-mail: the statement goes along, and why it can't go", () => {
    const preview = {
      StatementNum: 5,
      PatNum: 1,
      EmailAddressNum: 3,
      IsSenderReady: true,
      FromAddress: "office@example.com",
      ToAddress: "anna@example.com",
      Subject: "Statement",
      BodyText: "Hello",
      HtmlType: "Regular" as const,
      AttachmentName: "Statement.pdf",
    };
    expect(emailFault(preview, preview)).toBeUndefined();
    expect(emailFault(preview, { ...preview, ToAddress: " " })).toBe("Please enter an address.");
    expect(emailFault({ ...preview, IsSenderReady: false }, preview)).toMatch(/set up/);
    expect(emailFault({ ...preview, HtmlType: "Html" }, preview)).toMatch(/Windows app/);
    expect(emailBody(preview, { ...preview, Subject: "Yours" }, 50)).toMatchObject({
      EmailAddressNum: 3,
      Subject: "Yours",
      PatNum: 1,
      Attachments: [{ DisplayedFileName: "Statement.pdf", DocNum: 50 }],
    });
  });
});
