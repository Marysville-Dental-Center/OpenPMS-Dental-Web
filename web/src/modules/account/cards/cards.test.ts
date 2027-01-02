// SPDX-License-Identifier: AGPL-3.0-or-later
// Saved cards: no whole number anywhere, when a card is charged next, what a save sends, and who is asked before.
import { expect, test } from "vitest";
import { listsOf } from "../testing";
import {
  cardBody,
  cardFaults,
  cardFields,
  cardText,
  chargeDays,
  expiryText,
  fixedFields,
  frequencyText,
  lastFour,
  newCardBody,
  nextCharge,
  otherCardFor,
  readExpiry,
  type SavedCard,
  shownCards,
  showsAccountType,
  staysAt,
  whoIsAsked,
  withoutCharge,
} from "./cards";

const card = (more: Partial<SavedCard> = {}): SavedCard => ({
  CreditCardNum: 7,
  PatNum: 1,
  ItemOrder: 0,
  CCSource: "PayConnect",
  HasToken: true,
  TokensFor: ["PayConnect"],
  CCNumberMasked: "XXXXXXXXXXXX0142",
  CCExpiration: "2028-08-31",
  IsRecurringActive: true,
  ...more,
});
const recurring = card({
  ChargeAmt: 70,
  DateStart: "2026-03-10",
  DateStop: "2027-02-10",
  ChargeFrequency: { DaysOfMonth: [10] },
});
const programs = (...names: string[]) =>
  listsOf({ Programs: names.map((ProgName, ProgramNum) => ({ ProgramNum, ProgName, Enabled: true })) } as never);
const day = { today: "2027-01-01", isBank: false, canRecur: true };

test("only the last four digits are known, whatever comes", () => {
  expect(cardText(card())).toBe("•••• 0142");
  expect(lastFour("4111 1111 1111 1234")).toBe("1234");
  expect(cardFields(card({ CCNumberMasked: "4111-1111-1111-1234" })).four).toBe("1234");
  expect(expiryText("2028-08-31")).toBe("08/28");
});

test("cards of the patient portal aren't shown, but for those of Global Payments V1", () => {
  const all = [
    card(),
    card({ CreditCardNum: 8, CCSource: "XWebPortalLogin" }),
    card({ CreditCardNum: 9, CCSource: "EdgeExpressCNP" }),
  ];
  expect(shownCards(all).map(({ CreditCardNum }) => CreditCardNum)).toEqual([7, 9]);
});

test("how often, in words", () => {
  expect(frequencyText({ DaysOfMonth: [1, 11, 22] })).toBe("1st, 11th and 22nd of each month");
  expect(frequencyText({ DaysOfMonth: [3] })).toBe("3rd of each month");
  expect(frequencyText({ WeekDay: { Frequency: "EveryOther", Day: "Monday" } })).toBe("Every other Monday");
  expect(frequencyText({ WeekDay: { Frequency: "First", Day: "Friday" } })).toBe("First Friday of the month");
  expect(frequencyText(null)).toBe("");
});

test.each([
  [{ DaysOfMonth: [10] }, "2026-03-10", null, "2027-01-10"],
  [{ DaysOfMonth: [31] }, "2027-02-01", null, "2027-02-28"],
  [{ DaysOfMonth: [15, 1] }, "2027-01-02", null, "2027-01-15"],
  [{ DaysOfMonth: [10] }, "2026-03-10", "2027-01-09", null],
  // 2027-01-01 is a Friday.
  [{ WeekDay: { Frequency: "Every", Day: "Friday" } }, "2026-01-01", null, "2027-01-01"],
  [{ WeekDay: { Frequency: "EveryOther", Day: "Friday" } }, "2026-12-25", null, "2027-01-08"],
  [{ WeekDay: { Frequency: "First", Day: "Monday" } }, "2026-01-01", null, "2027-01-04"],
  // No fifth Monday in January: the last day of the month, as the charges are run.
  [{ WeekDay: { Frequency: "Fifth", Day: "Monday" } }, "2026-01-01", null, "2027-01-31"],
  [{ DaysOfMonth: [10] }, null, null, null],
] as const)("the next charge of %o from %s to %s is %s", (frequency, start, stop, next) => {
  expect(nextCharge(frequency as never, start, stop, "2027-01-01")).toBe(next);
});

test("an expiration is a month and a year", () => {
  expect(["0828", "08/28", "08-28", "08 28"].map(readExpiry)).toEqual(Array(4).fill("2028-08-01"));
  expect(["1328", "828", "", "0028"].map(readExpiry)).toEqual([null, null, null, null]);
});

test("what has to be right before a save", () => {
  const before = cardFields(card());
  const faults = (more: object) =>
    Object.keys(cardFaults({ ...before, ...more }, before, day)).filter(
      (name) => cardFaults({ ...before, ...more }, before, day)[name as "four"],
    );
  expect(faults({})).toEqual([]);
  expect(faults({ four: "12" })).toEqual(["four"]);
  expect(faults({ expires: "9928" })).toEqual(["expires"]);
  expect(faults({ PayPlanNum: 3 })).toEqual(["amount"]);
  expect(faults({ amount: 500 })).toEqual(["DateStart", "days"]);
  // For one that had none yet the start may be over already.
  expect(faults({ amount: 500, DateStart: "2026-12-01", days: [1] })).toEqual([]);
  const had = cardFields(recurring);
  expect(cardFaults({ ...had, DateStart: "2026-12-01" }, had, day).DateStart).toContain("today or later");
  expect(cardFaults(had, had, day)).toEqual({});
  expect(cardFaults({ ...before, expires: "" }, before, { ...day, isBank: true })).toEqual({});
});

test("a save sends what was changed and no more", () => {
  const before = cardFields(recurring);
  expect(cardBody(before, before, true)).toEqual({});
  expect(cardBody({ ...before, amount: 8050, Zip: "97001" }, before, true)).toEqual({ ChargeAmt: 80.5, Zip: "97001" });
  expect(cardBody({ ...before, days: [1, 15], DateStart: "2027-01-15" }, before, true)).toEqual({
    DateStart: "2027-01-15",
    ChargeFrequency: { DaysOfMonth: [1, 15] },
  });
  // Another day of the same month is no other expiration.
  expect(cardBody({ ...before, expires: "08/28" }, before, true)).toEqual({});
  expect(cardBody({ ...before, expires: "0930" }, before, true)).toEqual({ CCExpiration: "2030-09-01" });
});

test("a second charge on a card begins without the first one's", () => {
  const mine = { ...cardFields(withoutCharge(recurring)), amount: 2000, DateStart: "2027-01-05", days: [5] };
  const body = newCardBody(1, mine, {
    copyOf: { CreditCardNum: 7, CardHolderName: "Ines Demo" },
    ClinicNum: 0,
    canRecur: true,
  });
  expect(body).toMatchObject({
    PatNum: 1,
    CopyOfCreditCardNum: 7,
    CardHolderName: "Ines Demo",
    CCNumberMasked: "XXXXXXXXXXXX0142",
    ChargeAmt: 20,
    DateStart: "2027-01-05",
    ChargeFrequency: { DaysOfMonth: [5] },
    IsRecurringActive: true,
  });
  expect(body.PayPlanNum).toBeUndefined();
});

test("what is emptied or taken off a card that is used again is said, as the server begins with the first card", () => {
  const first = card({
    ...recurring,
    Address: "12 Example Way",
    Zip: "97201",
    Note: "Of her mother",
    PaymentType: 70,
    Procedures: ["EX001", "EX002"],
    ExcludeProcSync: true,
    CanChargeWhenNoBal: true,
  });
  const mine = {
    ...cardFields(withoutCharge(first)),
    Address: "",
    Zip: "",
    Note: "",
    PaymentType: null,
    Procedures: [],
    ExcludeProcSync: false,
    CanChargeWhenNoBal: false,
  };
  const given = { copyOf: first, ClinicNum: 0 };
  const plain = { Address: "", Zip: "", PaymentType: null, ExcludeProcSync: false, CanChargeWhenNoBal: false };
  expect(newCardBody(1, mine, { ...given, canRecur: true })).toMatchObject({ ...plain, Note: "", Procedures: [] });
  // Where nobody charges cards by themselves, the note and the procedures aren't on the screen.
  const without = newCardBody(1, mine, { ...given, canRecur: false });
  expect(without).toMatchObject(plain);
  expect([without.Note, without.Procedures]).toEqual([undefined, undefined]);
  // What was left as it was goes along just the same.
  const kept = newCardBody(1, { ...mine, Procedures: ["EX002"], PaymentType: 70 }, { ...given, canRecur: true });
  expect(kept).toMatchObject({ Procedures: ["EX002"], PaymentType: 70 });
  // A card that is none's copy says only what it has.
  const fresh = newCardBody(1, { ...cardFields({}), four: "0142", expires: "0830" }, { ClinicNum: 0, canRecur: true });
  expect(Object.keys(fresh).sort()).toEqual(
    ["CCExpiration", "CCNumberMasked", "ClinicNum", "IsRecurringActive", "PatNum"].sort(),
  );
});

test("a procedure that another active card pays is known", () => {
  const cards = [card(), { ...recurring, CreditCardNum: 8, Procedures: ["EX001"] }];
  expect(otherCardFor("EX001", 7, cards, "2027-01-01")?.CreditCardNum).toBe(8);
  expect(otherCardFor("EX001", 8, cards, "2027-01-01")).toBeUndefined();
  expect(otherCardFor("EX001", 7, cards, "2027-03-01")).toBeUndefined();
});

test.each([
  ["nobody", card(), ["PayConnect"], "delete"],
  ["processor", card({ CCSource: "PaySimple", TokensFor: ["PaySimple"] }), ["PaySimple"], "delete"],
  ["nobody", card({ CCSource: "PaySimple", TokensFor: ["PaySimple"] }), ["PaySimple"], "expiration"],
  ["nobody", card({ CCSource: "PaySimple", TokensFor: ["PaySimple"], IsTokenShared: true }), ["PaySimple"], "delete"],
  ["processor", card({ CCSource: "EdgeExpressCNP", TokensFor: ["GlobalPaymentsV1"] }), ["EdgeExpress"], "expiration"],
  ["nobody", card({ CCSource: "EdgeExpressCNP", TokensFor: ["GlobalPaymentsV1"] }), [], "delete"],
  ["workstation", card({ CCSource: "XServer", TokensFor: ["XCharge"] }), ["Xcharge"], "delete"],
] as const)("%s is asked before", (who, one, names, what) => {
  expect(whoIsAsked(one as SavedCard, programs(...names), what)).toBe(who);
});
test("PayConnect keeps a card that is deleted here", () => {
  expect(staysAt(card())).toBe("PayConnect");
  expect(staysAt(card({ TokensFor: ["PaySimple"] }))).toBe("");
});

test("the days that a payment can be for: of late, and none before the start", () => {
  const days = (ChargeFrequency: object, DateStart = "2025-01-01", today = "2027-01-10") =>
    chargeDays({ ChargeFrequency, DateStart } as never, today);
  // This month's is still to come, so only the last one.
  expect(days({ DaysOfMonth: [15] })).toEqual(["2026-12-15"]);
  expect(days({ DaysOfMonth: [5] })).toEqual(["2027-01-05", "2026-12-05"]);
  expect(days({ DaysOfMonth: [31] }, "2025-01-01", "2026-03-31")).toEqual(["2026-03-31", "2026-02-28"]);
  expect(days({ DaysOfMonth: [5, 15] })).toEqual(["2027-01-05", "2026-12-15", "2026-12-05", "2026-11-15"]);
  expect(days({ WeekDay: { Frequency: "First", Day: "Monday" } })).toEqual(["2027-01-04", "2026-12-07"]);
  // As the Windows app counts them: from the next one two weeks back, and so on.
  const everyOther = { WeekDay: { Frequency: "EveryOther", Day: "Friday" } };
  expect(days(everyOther, "2026-12-10")).toEqual(["2027-01-01", "2026-12-18"]);
  expect(days({ DaysOfMonth: [5] }, "2027-01-06")).toEqual([]);
});

test("what a processor keeps with its token is not changed by hand", () => {
  expect(fixedFields(programs())).toEqual({ expires: false, Zip: false });
  expect(fixedFields(programs("PayConnect"))).toEqual({ expires: true, Zip: false });
  expect(fixedFields(programs("PaySimple"))).toEqual({ expires: true, Zip: true });
  expect([showsAccountType(programs("PayConnect")), showsAccountType(programs("PaySimple"))]).toEqual([false, true]);
});
