// SPDX-License-Identifier: AGPL-3.0-or-later
// Repeating charges: which codes can be one, what has to be right, and that a save sends only what was changed.
import { expect, test } from "vitest";
import { listsOf } from "../testing";
import {
  codeChoices,
  extrasOf,
  firstBillingDay,
  nowBody,
  partOf,
  repeatBody,
  repeatFaults,
  repeatFields,
  repeatWords,
} from "./repeating";

const stored = {
  RepeatChargeNum: 5,
  PatNum: 1,
  ProcCode: "EX007",
  ChargeAmt: 15,
  DateStart: "2026-11-15",
  DateStop: null,
  Note: "By mail",
  IsEnabled: true,
  UnearnedTypes: "41,42",
};
const before = repeatFields(stored, null);
const today = "2027-01-01";
const faultsOf = (more: object, isNew = false) =>
  Object.entries(repeatFaults({ ...before, ...more }, before, { today, isNew }))
    .filter(([, fault]) => fault)
    .map(([name]) => name);

test("only codes for the whole mouth, or for none of its parts", () => {
  const ProcedureCodes = [
    { CodeNum: 1, ProcCode: "EX001", Descript: "Filling", TreatArea: "Surf" },
    { CodeNum: 7, ProcCode: "EX007", Descript: "Refill", TreatArea: "Mouth" },
    { CodeNum: 8, ProcCode: "EX008", Descript: "Fee", TreatArea: "None" },
  ];
  expect(codeChoices(listsOf({ ProcedureCodes } as never)).map(({ value }) => value)).toEqual(["EX007", "EX008"]);
});

test("what has to be right", () => {
  expect(faultsOf({})).toEqual([]);
  expect(faultsOf({ amount: -100, CreatesClaim: true })).toEqual(["amount"]);
  expect(faultsOf({ DateStart: null })).toEqual(["DateStart"]);
  expect(faultsOf({ DateStart: "2026-12-28" })).toEqual(["DateStart"]);
  expect(faultsOf({ DateStart: "2026-12-29" })).toEqual([]);
  // A stored one keeps its old start; a new one can't have it.
  expect(faultsOf({}, true)).toEqual(["DateStart"]);
  expect(faultsOf({ billingDay: 32 })).toEqual(["billingDay"]);
  expect(faultsOf({ ProcCode: "" }, true)).toEqual(["ProcCode", "DateStart"]);
});

test("a distributor's own fields: by the code, checked, and sent only there", () => {
  const own = listsOf({ prefs: { DistributorKey: "1" } });
  const erx = extrasOf(own, "Z100");
  expect(erx).toEqual({ isDistributor: true, isErx: true, other: null });
  expect(extrasOf(own, "Z10").isErx).toBe(false);
  expect(extrasOf(own, "038").other).toBe("Zipwhip Amount");
  expect(extrasOf(own, "050").other).toBe("Usage Rate");
  expect(extrasOf(listsOf(), "Z100")).toEqual({ isDistributor: false, isErx: false, other: null });

  const faults = (more: object, was: object = {}, extras = erx) => {
    const first = { ...before, ...was };
    const { Npi, ErxAccountId, other } = repeatFaults({ ...first, ...more }, first, { today, isNew: false, extras });
    return [Npi, ErxAccountId, other].map(Boolean);
  };
  expect(faults({})).toEqual([true, false, false]);
  expect(faults({ Npi: "1234567893", ErxAccountId: "DS;12-AbC45" })).toEqual([false, false, false]);
  expect(faults({ Npi: "1234567893", ErxAccountId: "12-AbC4" })).toEqual([false, true, false]);
  // Once set, the second amount stays one.
  const texting = extrasOf(own, "038");
  expect(faults({ other: null }, { other: 500 }, texting)).toEqual([false, false, true]);
  expect(faults({ other: null }, {}, texting)).toEqual([false, false, false]);

  const changed = { ...before, Npi: "1234567893", other: 250 };
  expect(repeatBody(1, 5, changed, before, erx)).toEqual({ PatNum: 1, RepeatChargeNum: 5, Npi: "1234567893" });
  expect(repeatBody(1, 5, changed, before, texting)).toEqual({ PatNum: 1, RepeatChargeNum: 5, ChargeAmtAlt: 2.5 });
  expect(repeatBody(1, 5, changed, before)).toEqual({ PatNum: 1, RepeatChargeNum: 5 });
  expect(repeatFields({ ...stored, ChargeAmtAlt: -1 }, null).other).toBe(null);
});

test("a stored one sends what was changed, a new one everything", () => {
  expect(repeatBody(1, 5, before, before)).toEqual({ PatNum: 1, RepeatChargeNum: 5 });
  expect(repeatBody(1, 5, { ...before, amount: 2050, types: new Set() }, before)).toEqual({
    PatNum: 1,
    RepeatChargeNum: 5,
    ChargeAmt: 20.5,
    UnearnedTypes: [],
  });
  expect(repeatBody(1, undefined, { ...before, billingDay: 15 }, before)).toMatchObject({
    ProcCode: "EX007",
    ChargeAmt: 15,
    DateStart: "2026-11-15",
    IsEnabled: true,
    UnearnedTypes: [41, 42],
    BillingCycleDay: 15,
  });
  expect(nowBody(before)).toMatchObject({ ChargeAmt: 15, UnearnedTypes: [41, 42] });
});

test("the first charge that runs brings the day of today as billing day; with another one the patient's stays", () => {
  const first = (...charges: object[]) => firstBillingDay(3, charges as never, { PatNum: 1, today: "2027-01-12" });
  expect(first()).toBe(12);
  expect(first({ PatNum: 1, DateStart: "2026-10-01", DateStop: null })).toBe(3);
  expect(first({ PatNum: 1, DateStart: "2026-10-01", DateStop: "2027-01-12" })).toBe(3);
  expect(first({ PatNum: 1, DateStart: "2026-10-01", DateStop: "2027-01-11" })).toBe(12);
  expect(first({ PatNum: 1, DateStart: "2027-02-01" }, { PatNum: 2, DateStart: "2026-10-01" })).toBe(12);
});

test("a sentence says what will happen", () => {
  const words = (more: object, prefs = {}) =>
    repeatWords({ ...before, ...more }, { who: "Anna Sample", today, lists: listsOf({ prefs }) });
  expect(words({ DateStart: "2027-01-15" })).toBe(
    "From 01/15/2027 on, each month, a completed procedure of $15.00 goes on the account of Anna Sample.",
  );
  expect(words({ DateStart: "2027-01-15", Frequency: "Quarterly", billingDay: 3 })).toContain(
    "every three months, on billing day 3,",
  );
  expect(words({ IsEnabled: false })).toContain("nothing is charged");
  expect(words({ DateStart: "2026-12-30" }, { RepeatingChargesAllowBackdating: "0" })).toContain("the next one");
  expect(words({ DateStart: "2026-12-30" })).not.toContain("the next one");
});

test("a total in equal parts, in whole cents", () => {
  expect(partOf(10_000, 3)).toBe(3333);
  expect(partOf(0, 3)).toBe(null);
  expect(partOf(10_000, 0)).toBe(null);
});
