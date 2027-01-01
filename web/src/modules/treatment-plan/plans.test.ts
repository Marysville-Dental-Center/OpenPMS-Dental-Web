// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import type { EditWindow } from "./answers";
import { chosenFields, hasBothFees, hasTaxColumn } from "./fields";
import { listsFor, planAnswer } from "./invented";
import { chosenInstead, chosenPlan, dayOf, procedureLists } from "./plans";

const lists = listsFor();

test("the practice's columns in its order, with its names, and wide enough", () => {
  const own = chosenFields(listsFor({}, ["Pat", "Predet", "Fee", "Cat% UCR", "Unheard of"]).fields);
  expect(own.map((field) => field.title)).toEqual(["Patient pays", "Fee", "Cat% Std Fee"]);
  expect(own.every((field) => field.width > 50)).toBe(true);
  expect([hasBothFees(own), hasTaxColumn(own)]).toEqual([true, false]);
});

// ---- Lists ----

test("priorities, colors and the buttons of other programs", () => {
  const found = [...lists.priorities.values()].map(({ name, color, order, isHidden }) => [
    name,
    color,
    order,
    isHidden,
  ]);
  expect(found).toEqual([
    ["1", "#c00000", 0, false],
    ["2", undefined, 1, false],
    ["Old", undefined, 2, true],
  ]);
  expect(lists.links(912).map(({ text }) => text)).toEqual(["Made Up"]);
  expect([lists.prognosis(21), lists.diagnosis(31), lists.diagnosis(null)]).toEqual(["Good", "W", ""]);
});

// ---- Plans ----

const plans = [
  planAnswer(1, "Active", "Now"),
  planAnswer(2, "Saved", "A", { DateTDeclined: "2026-12-15T03:30:00Z", TreatPlanNumChosen: 3 }),
  planAnswer(3, "Saved", "B", { ResponsParty: 8 }),
  planAnswer(4, "Saved", "C", { DateTDeclined: "2026-12-15T03:30:00Z", TreatPlanNumChosen: 99 }),
];

test("one plan is always chosen: the one in the address, else the first", () => {
  expect(chosenPlan(plans, 3)?.Heading).toBe("B");
  expect(chosenPlan(plans, 77)?.Heading).toBe("Now");
  expect(chosenPlan(plans, null)?.Heading).toBe("Now");
  expect(chosenPlan([], 3)).toBeUndefined();
});

test("declined plans name the one that was signed instead, as long as it is there", () => {
  expect(plans.map((plan) => chosenInstead(plan, plans))).toEqual(["", "B", "", ""]);
});

test("a day is the practice's and not the computer's", () => {
  expect(dayOf("2026-12-14T23:30:00-08:00")).toBe("2026-12-14");
  expect([dayOf(null), dayOf(undefined)]).toEqual([null, null]);
});

// ---- The panel of a plan ----

const procedure = (ProcNum: number, more: Partial<EditWindow["Procedures"][number]> = {}) => ({
  ProcNum,
  ProcStatus: "TP" as const,
  Priority: null,
  CodeNum: 1,
  ToothNum: "",
  ToothRange: "",
  Surf: "",
  IsLingualClassV: false,
  ProcNumLab: null,
  ProcDate: null,
  AptNum: null,
  AptStatus: null,
  PlannedAptNum: null,
  PlannedAptStatus: null,
  TreatPlanNums: [],
  ...more,
});

test("what is on a plan and what could be added", () => {
  const window = (TPStatus: "Active" | "Inactive"): EditWindow => ({
    PatNum: 1,
    TreatPlan: { TreatPlanNum: 5, TPStatus },
    TreatPlanETag: "1",
    TreatPlanNumUnassigned: 9,
    HasDiscountPlan: false,
    Procedures: [
      procedure(1, { TreatPlanNums: [5, 6, 9], ToothNum: "14" }),
      procedure(2, {
        TreatPlanNums: [5],
        ToothNum: "3",
        AptNum: 4,
        AptStatus: "Broken",
        PlannedAptNum: 3,
        PlannedAptStatus: "Planned",
      }),
      procedure(3, { TreatPlanNums: [6], AptNum: 4, AptStatus: "Scheduled", Priority: 12 }),
      procedure(4, { TreatPlanNums: [9], ProcStatus: "TPi" }),
      procedure(5, { TreatPlanNums: [5], CodeNum: 2, ProcNumLab: 1 }),
    ],
    Covers: { PatNums: [1] },
  });
  const inactive = procedureLists(window("Inactive"), lists);
  expect(inactive.isOn.map((row) => row.ProcNum)).toEqual([2, 1, 5]);
  expect(inactive.isAvailable.map((row) => row.ProcNum)).toEqual([4, 3]);
  expect(inactive.isOn.map((row) => [row.plans, row.appointments, row.description])).toEqual([
    [1, "BP", "Sample filling"],
    [2, "", "Sample filling"],
    [1, "", "^ ^ Cap"],
  ]);
  // What has an appointment belongs to the active plan.
  expect(procedureLists(window("Active"), lists).isOn.map((row) => row.ProcNum)).toEqual([3, 2, 1, 5]);
});
