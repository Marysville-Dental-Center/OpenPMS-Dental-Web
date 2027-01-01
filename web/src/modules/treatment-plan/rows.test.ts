// SPDX-License-Identifier: AGPL-3.0-or-later
// The amounts are worked out by hand from docs/pages/treatment-plan.md.
import { expect, test } from "vitest";
import { coverage, insured, listsFor, planAnswer, plannedAnswer, savedAnswer, screenAnswer } from "./invented";
import { type How, inChosenOrder, plannedRow, rowsOf, sumOf, together, withSubtotals } from "./rows";

const lists = listsFor();
const usual: How = { isLimited: true, hasTaxColumn: false, hasBothFees: false };
const both = screenAnswer(912, { PatPlans: [insured(1), insured(2)] });
const nobodyPays = screenAnswer(912);

test("the amounts with and without maximum and deductible", () => {
  // 230 of fee, 30 written off, 10 of own discount: 190 are left for the insurances and the patient.
  const row = plannedAnswer(1, {
    FeeAmt: 230,
    FeeAllowed: 200,
    WriteOff: 30,
    ProcDiscount: 10.1,
    Coverages: [
      // They come in any order, and are found by plan and subscriber.
      coverage(2, { InsEst: 20, BaseEst: 30 }),
      coverage(1, { InsEst: 110.55, BaseEst: 160 }),
    ],
    PatAmt: 59.35,
    PatAmtWithoutMax: 0,
  });
  expect(plannedRow(both, row, lists, usual)).toMatchObject({
    fee: 23000,
    allowed: 20000,
    first: 11055,
    second: 2000,
    discount: 4010,
    patient: 5935,
  });
  expect(plannedRow(both, row, lists, { ...usual, isLimited: false })).toMatchObject({
    first: 16000,
    second: 3000,
    discount: 4010,
    patient: 0,
  });
});

test("without insurance nothing is allowed, and the discount plan stands where the first insurance would", () => {
  expect(plannedRow(nobodyPays, plannedAnswer(1, { FeeAllowed: null }), lists, usual)).toMatchObject({
    allowed: 0,
    first: 0,
  });
  const row = plannedAnswer(1, { FeeAmt: 120, DiscountPlanAmt: 24, PatAmt: 96, PatAmtWithoutMax: 96 });
  expect(plannedRow(nobodyPays, row, lists, usual)).toMatchObject({ first: 2400, second: 0, patient: 9600 });
  expect(plannedRow(both, { ...row, Coverages: [coverage(1, { InsEst: 50 })] }, lists, usual).first).toBe(5000);
});

test("where both fees show, what lies between them is a discount too, for a percentage plan only", () => {
  const row = plannedAnswer(1, { FeeAmt: 150, CatPercUCR: 200, WriteOff: 5, ProcDiscount: 10 });
  const percentage = screenAnswer(912, { PatPlans: [insured(1, "")] });
  const how = { ...usual, hasBothFees: true };
  expect(plannedRow(percentage, row, lists, how).discount).toBe(6500);
  expect(plannedRow(percentage, { ...row, CatPercUCR: 100 }, lists, how).discount).toBe(1500);
  expect(plannedRow(percentage, row, lists, usual).discount).toBe(1500);
  expect(plannedRow(both, row, lists, how).discount).toBe(1500);
});

test("the description is put together line by line", () => {
  const row = plannedAnswer(1, {
    CodeNum: 3,
    ToothRange: "2,3,4",
    EstimateNotes: "Paid by the table",
    IsByAppointment: true,
    EstimateDate: "2027-01-12",
    TaxAmt: 4.5,
    Coverages: [
      coverage(1, { DeductibleApplied: 50 }),
      coverage(2, {
        IsZeroForFrequency: true,
        FrequencyNote: "Frequency limit 2 per 3 years, last 3/4/2025, per the payer",
      }),
    ],
  });
  const shown = plannedRow(both, row, lists, usual);
  expect(shown.description.split("\n")).toEqual([
    "Sample partial #2-4",
    "Paid by the table",
    "Estimated as of 1/12/2027",
    "Pri Deduct Applied: $50.00 - Frequency limit 2 per 3 years",
    "Tax Est: 4.50",
  ]);
  expect(shown.why).toBe("Secondary: Frequency limit 2 per 3 years, last 3/4/2025, per the payer");
  // The box takes the notes away, and a column for the tax takes its line.
  expect(plannedRow(both, row, lists, { ...usual, isLimited: false, hasTaxColumn: true }).description).toBe(
    "Sample partial #2-4 - Frequency limit 2 per 3 years",
  );
});

test("the name for patients comes first, a lab procedure is marked, and a discount plan says its own limits", () => {
  const describe = (more: Parameters<typeof plannedAnswer>[1]) =>
    plannedRow(nobodyPays, plannedAnswer(1, more), lists, usual).description;
  expect(describe({ CodeNum: 2 })).toBe("Cap");
  expect(describe({ CodeNum: 2, ProcNumLab: 9 })).toBe("^ ^ Cap");
  expect(describe({ DiscountPlanAmt: 0, IsOverFrequency: true, IsOverAnnualMax: true })).toBe(
    "Sample filling - Frequency Limitation",
  );
  expect(describe({ DiscountPlanAmt: 0, IsOverAnnualMax: true })).toBe("Sample filling - Over Annual Max");
  // The appointment's day is the page's own: nothing to say.
  expect(describe({ IsByAppointment: true })).toBe("Sample filling");
});

test("a limit of the program's own is said shortly, and its amount is 0 with and without the box", () => {
  const row = plannedAnswer(1, {
    Coverages: [
      coverage(1, {
        InsEst: 0,
        BaseEst: 70,
        DeductibleApplied: 50,
        IsZeroForFrequency: true,
        FrequencyNote: "Frequency Limitation",
      }),
    ],
  });
  const shown = plannedRow(both, row, lists, { ...usual, isLimited: false });
  expect(shown.first).toBe(0);
  expect(plannedRow(both, row, lists, usual).description).toBe("Sample filling - Frequency Limitation");
});

test("a preauthorization is wanted until the provider has declined it or it went out", () => {
  const marks = (decided: How["decided"]) =>
    [1, 2, 3, 4, 5, 6].map(
      (number) =>
        plannedRow(both, plannedAnswer(number, { PreAuthNeed: "Practice" }), lists, { ...usual, decided }).preAuth,
    );
  const needed = "needed";
  // Nobody knows, or nothing is decided.
  expect(marks(undefined)).toEqual([needed, needed, needed, needed, needed, needed]);
  expect(marks(new Map())).toEqual([needed, needed, needed, needed, needed, needed]);
  const states = ["Waiting", "Declined", "Sent", "Answered", "Lapsed"] as const;
  expect(marks(new Map(states.map((state, at) => [at + 1, state])))).toEqual([
    "onItsWay",
    null,
    null,
    null,
    null,
    needed,
  ]);
  // Nobody wants one.
  const row = plannedAnswer(1, { PreAuthNeed: null });
  expect(plannedRow(both, row, lists, { ...usual, decided: new Map([[1, "Waiting"]]) }).preAuth).toBeNull();
});

test("letters for the appointment", () => {
  const letter = (more: Parameters<typeof plannedAnswer>[1]) =>
    plannedRow(nobodyPays, plannedAnswer(1, more), lists, usual).appointment;
  expect(letter({})).toBe("");
  expect(letter({ PlannedAptNum: 5 })).toBe("P");
  expect(letter({ AptNum: 4, AptStatus: "Scheduled", PlannedAptNum: 5 })).toBe("X");
  expect(letter({ AptNum: 4, AptStatus: "UnschedList" })).toBe("U");
});

test("a saved plan shows what was stored, in its own order", () => {
  const plan = planAnswer(5, "Saved", "Old", {
    SavedRows: [
      savedAnswer(2, {
        Priority: 12,
        Descript: "Typed by hand",
        FeeAmt: 100,
        FeeAllowed: -1,
        PatAmt: 77,
        IsDone: true,
      }),
      savedAnswer(1, { Priority: 11, FeeAmt: 50, PriInsAmt: 20, Discount: 5 }),
    ],
  });
  const rows = rowsOf(both, plan, lists, usual, true);
  expect(rows.map((row) => [row.key, row.ProcNum, row.description, row.isDone])).toEqual([
    [2, 1002, "Typed by hand", true],
    [1, 1001, "Sample filling", false],
  ]);
  // Nothing is worked out anew: 77 of 100 stays, though nobody pays the rest.
  expect(rows[0]).toMatchObject({ allowed: null, patient: 7700 });
});

test("the order: priority, then tooth if chosen, then day, then number; none last; labs below their own", () => {
  const rows = [
    plannedAnswer(1, { Priority: 11, ToothNum: "14" }),
    plannedAnswer(2, { Priority: 11, ToothNum: "A" }),
    plannedAnswer(3, { Priority: 12, ToothNum: "9", ProcDate: "2026-12-02" }),
    plannedAnswer(4, { Priority: 12, ToothNum: "9", ProcDate: "2026-12-01" }),
    plannedAnswer(5, { ToothNum: "1" }),
    plannedAnswer(6, { Priority: 12, ProcNumLab: 1 }),
    plannedAnswer(7, { Priority: 999, ToothNum: "2" }),
  ];
  const order = (isSorted: boolean, byTooth: boolean) =>
    inChosenOrder({ ...both, IsSortedByTooth: isSorted }, rows, lists, byTooth).map((row) => row.ProcNum);
  expect(order(false, true)).toEqual([2, 1, 6, 4, 3, 5, 7]);
  expect(order(true, false)).toEqual([1, 6, 2, 4, 3, 5, 7]);
  // As it came: the API's order is the practice's.
  expect(order(false, false)).toEqual([1, 2, 3, 4, 5, 6, 7]);
});

test("subtotals below each priority, and what isn't billed doesn't count as allowed", () => {
  const plan = planAnswer(5, "Active", "Active", {
    Rows: [
      plannedAnswer(1, { Priority: 11, FeeAmt: 200, FeeAllowed: 150, PatAmt: 50.5 }),
      plannedAnswer(2, { Priority: 11, FeeAmt: 100.1, FeeAllowed: null, PatAmt: 100.1 }),
      plannedAnswer(3, { Priority: null, FeeAmt: 0.2, FeeAllowed: 0.2, PatAmt: 0 }),
    ],
  });
  const rows = rowsOf(both, plan, lists, usual);
  const shown = withSubtotals(rows);
  expect(shown.map((row) => [row.isSum, row.Priority, row.fee, row.allowed, row.patient])).toEqual([
    [false, 11, 20000, 15000, 5050],
    [false, 11, 10010, null, 10010],
    [true, 11, 30010, 15000, 15060],
    [false, null, 20, 20, 0],
    [true, null, 20, 20, 0],
  ]);
  expect(new Set(shown.map((row) => row.key)).size).toBe(5);
  expect(sumOf(rows)).toMatchObject({ fee: 30030, allowed: 15020, patient: 15060 });
  expect(withSubtotals([])).toEqual([]);
});

test("a lab procedure and its own are selected together", () => {
  const plan = planAnswer(5, "Active", "Active", {
    Rows: [
      plannedAnswer(1),
      plannedAnswer(2, { ProcNumLab: 1 }),
      plannedAnswer(3, { ProcNumLab: 1 }),
      plannedAnswer(4),
    ],
  });
  const rows = rowsOf(both, plan, lists, usual);
  const select = (before: number[], now: number[]) => [...together(rows, new Set(before), new Set(now))].sort();
  expect(select([], [1])).toEqual([1, 2, 3]);
  expect(select([4], [2])).toEqual([1, 2, 3]);
  expect(select([1, 2, 3], [4])).toEqual([4]);
  expect(select([4], [4, 3])).toEqual([1, 2, 3, 4]);
  // One is taken out with Ctrl: all of them go.
  expect(select([1, 2, 3, 4], [1, 3, 4])).toEqual([4]);
  expect(select([1, 2, 3, 4], [1, 2, 3])).toEqual([1, 2, 3]);
});
