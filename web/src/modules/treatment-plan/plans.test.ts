// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import type { EditWindow } from "./answers";
import { chosenFields, hasBothFees, hasTaxColumn, shownFields } from "./fields";
import { readableInk } from "./ink";
import { listsFor, planAnswer, screenAnswer } from "./invented";
import { benefitsOf, chosenInstead, chosenPlan, dayOf, personName, planColumns, procedureLists } from "./plans";

const lists = listsFor();

// ---- Columns ----

const all = { fees: true, insurance: true, discount: true };
const names = (fields: ReturnType<typeof chosenFields>) => fields.map((field) => field.name);

test("the columns that show unless the practice chose others", () => {
  const usual = chosenFields([]);
  expect(names(shownFields(usual, "Insurance", all))).toEqual(
    ["Done", "Priority", "Tth", "Surf", "Code", "Sub", "Description"].concat([
      "Fee",
      "Allowed",
      "Pri Ins",
      "Sec Ins",
      "Discount",
      "Pat",
    ]),
  );
  expect(names(shownFields(usual, "Discount", all)).slice(7)).toEqual(["Fee", "DPlan", "Discount", "Pat"]);
});

test("the boxes take columns away, and the patient's part goes with the last of them", () => {
  const usual = chosenFields([]);
  const amounts = (boxes: Partial<typeof all>, fields = usual) =>
    names(shownFields(fields, "Insurance", { ...all, ...boxes })).filter(
      (name) => !names(usual).slice(0, 7).includes(name),
    );
  expect(amounts({ insurance: false })).toEqual(["Fee", "Discount", "Pat"]);
  expect(amounts({ insurance: false, discount: false })).toEqual(["Fee"]);
  expect(amounts({ fees: false, insurance: false, discount: false })).toEqual([]);
  const withTax = [...usual, ...chosenFields([{ name: "Tax Est", title: "", width: 50 }])];
  expect(amounts({ insurance: false, discount: false }, withTax)).toEqual(["Fee", "Pat", "Tax Est"]);
});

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
  expect(lists.links).toEqual(["Made Up"]);
  expect([lists.prognosis(21), lists.diagnosis(31), lists.diagnosis(null)]).toEqual(["Good", "W", ""]);
});

test("a color that can't be read gets darker, one that can stays", () => {
  expect(readableInk("#c00000")).toBe("#c00000");
  const yellow = readableInk("#ffff00");
  expect(yellow).not.toBe("#ffff00");
  // Still yellow: as much red as green, and no blue.
  expect(yellow.slice(1, 3)).toBe(yellow.slice(3, 5));
  expect(yellow.slice(5)).toBe("00");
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
  expect(planColumns(plans)).toEqual({ hasDeclined: true, hasResponsible: true });
  expect(planColumns(plans.slice(0, 1))).toEqual({ hasDeclined: false, hasResponsible: false });
  expect(plans.map((plan) => chosenInstead(plan, plans))).toEqual(["", "B", "", ""]);
});

test("a day is the practice's and not the computer's", () => {
  expect(dayOf("2026-12-14T23:30:00-08:00")).toBe("2026-12-14");
  expect([dayOf(null), dayOf(undefined)]).toEqual([null, null]);
});

test("a name as the Windows app writes it", () => {
  const names = { PatNum: 8, LName: "Sample", FName: "Anna", MiddleI: "B", Preferred: "Annie" };
  expect(personName(names)).toBe("Sample, 'Annie' Anna B");
  expect(personName(null)).toBe("");
});

// ---- Benefits ----

test("the boxes of insurance, with nothing where there is no such amount", () => {
  const left = {
    PatPlanNum: 31,
    FamilyAnnualMax: null,
    FamilyDeductible: 150,
    AnnualMax: 1500,
    Deductible: 50,
    DeductibleRemaining: 0,
    Remaining: 410.5,
    PendingInsEst: 160,
    InsUsed: 929.5,
  };
  const [family, individual] = benefitsOf(screenAnswer(1, { Summary: { Coverages: [left], DiscountPlanUsed: null } }));
  expect(family?.lines.map((line) => line.amounts)).toEqual([
    [null, null],
    [15000, null],
  ]);
  expect(individual?.lines.map((line) => line.amounts[0])).toEqual([150000, 5000, 0, 92950, 16000, 41050]);
  // Somebody without insurance has the same boxes, and nothing in them.
  expect(
    benefitsOf(screenAnswer(1))
      .flatMap((box) => box.lines.flatMap((line) => line.amounts))
      .every((one) => one === null),
  ).toBe(true);
});

test("the box of a discount plan", () => {
  const amounts = (AnnualMax: number, DiscountPlanUsed: number | null) =>
    benefitsOf(
      screenAnswer(1, {
        DiscountPlanSub: { DiscountSubNum: 1 },
        DiscountPlan: { AnnualMax },
        Summary: { Coverages: [], DiscountPlanUsed },
      }),
    ).flatMap((box) => box.lines.flatMap((line) => line.amounts));
  expect(amounts(1000, 240)).toEqual([100000, 24000, 76000]);
  // -1 is no maximum; null is a day on which the patient doesn't have the plan.
  expect(amounts(-1, 240)).toEqual([null, 24000, null]);
  expect(amounts(1000, null)).toEqual([null, null, null]);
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
