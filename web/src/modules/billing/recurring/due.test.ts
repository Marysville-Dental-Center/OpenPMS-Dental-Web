// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { linesOf, type Run, recurringLines } from "../charges/run";
import * as rules from "./due";

const due = (CreditCardNum: number, more: Partial<rules.Due> = {}): rules.Due => ({
  CreditCardNum,
  PatNum: 911,
  PatientName: { LName: "Demo", FName: "Jon", MiddleI: "", Preferred: "" },
  Guarantor: 911,
  ClinicNum: 0,
  ChargeAmt: 145,
  CanChargeWhenNoBal: false,
  ChargeDate: "2026-12-31",
  CardLast4: "0042",
  ProgramNum: 72,
  ProcessorUsable: true,
  ...more,
});

test("marked cards are sorted into what is charged, asked about and left out", () => {
  const sorted = rules.sortedForCharge([
    due(1),
    due(2, { IsRecurringActive: false, InDoubtRecurringChargeNum: 7 }),
    due(3, { InDoubtRecurringChargeNum: 8, ProcessorUsable: false }),
    due(4, { ProcessorUsable: false }),
  ]);
  const nums = (some: rules.Due[]) => some.map(({ CreditCardNum }) => CreditCardNum);
  expect([sorted.toCharge, sorted.inactive, sorted.inDoubt, sorted.notUsable].map(nums)).toEqual([[1], [2], [3], [4]]);
  expect(rules.leftOutText(sorted)).toBe(
    "1 card left out: inactive. 1 card left out: the card processor is not set up (Setup, Program Links).",
  );
  expect(rules.chargeTitle([due(1), due(5, { ChargeAmt: 0.1 })])).toBe("Charge 2 cards, $145.10?");
});

test("the filters leave out inactive cards, other clinics and earlier days", () => {
  const all: rules.Filter = { clinics: new Set(), hasInactive: false, from: null };
  expect(rules.isShown(due(1), all)).toBe(true);
  expect(rules.isShown(due(1, { IsRecurringActive: false }), all)).toBe(false);
  expect(rules.isShown(due(1, { ClinicNum: 2 }), { ...all, clinics: new Set([0]) })).toBe(false);
  expect(rules.isShown(due(1, { ChargeDate: "2026-12-30" }), { ...all, from: "2026-12-31" })).toBe(false);
});

test("what one should know stands above the list", () => {
  expect(rules.noticeOf([due(1)])).toBe("");
  expect(rules.noticeOf([due(1, { InDoubtRecurringChargeNum: 7 }), due(2, { ProcessorUsable: false })])).toBe(
    "1 in doubt (highlighted): Charge asks about them. 1 whose card processor is not set up.",
  );
  expect(rules.doubtText("Mock, Hugo", "Card 0017", 61)).toContain("its reference begins RC61-.");
});

test("Force Duplicates is there for the processors that know it, as the practice has set it up", () => {
  const program = (ProgramNum: number, ProgName: string, Enabled = true) => ({ ProgramNum, ProgName, Enabled });
  const property = (ProgramNum: number, PropertyDesc: string, PropertyValue: string) => ({
    ProgramNum,
    PropertyDesc,
    PropertyValue,
    ClinicNum: null,
  });
  expect(rules.hasProcessor([program(1, "Transworld")])).toBe(false);
  expect(rules.forceFirst([program(1, "PaySimple")], [])).toBeNull();
  const both = [program(1, "PayConnect"), program(2, "Xcharge")];
  const values = [property(1, "PayConnectForceRecurringCharge", "1"), property(2, "XChargeForceRecurringCharge", "0")];
  expect(rules.forceFirst(both, values)).toBe(false);
  expect(rules.forceFirst([program(1, "PayConnect"), program(2, "Xcharge", false)], values)).toBe(true);
});

test("a run of cards says what became of each", () => {
  const run: Run = {
    RunNum: 1,
    JobNum: 1,
    JobType: "RecurringCharges",
    State: "Cancelled",
    Total: 5,
    Done: 3,
    Charged: 1,
    AmountCharged: 145,
    Declined: 1,
    InDoubt: 1,
  };
  const lines = recurringLines(run);
  expect(lines[0]).toBe("1 charged, $145.00. 1 failed. 1 in doubt.");
  expect(lines[1]).toBe("Charging stopped. Cards not reached were not charged.");
  expect(lines[2]).toMatch(/They are not charged again/);
  expect(recurringLines({ ...run, State: "Running" })[1]).toBe("3 of 5 cards");
  expect(linesOf({ ...run, State: "Running" })).toEqual(["3 of 5 accounts"]);
});
