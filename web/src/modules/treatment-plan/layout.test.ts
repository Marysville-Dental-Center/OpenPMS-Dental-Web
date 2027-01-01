// SPDX-License-Identifier: AGPL-3.0-or-later
// Groups, columns, estimate, benefits and plans. The amounts are worked out by hand from docs/pages/treatment-plan.md.
import { expect, test } from "vitest";
import type { Plan, PlannedRow, Screen } from "./answers";
import { columnChoices, hasTotalRow, insurance, marksOf, partsOfRow } from "./choices";
import { benefitCards, estimateOf, paidFor, payerOf } from "./estimate";
import { groupsOf, noPriority } from "./groups";
import { coverage, insured, listsFor, planAnswer, plannedAnswer, savedAnswer, screenAnswer } from "./invented";
import { type How, rowsOf, sumOf } from "./rows";
import { planChoices } from "./segments";

const lists = listsFor();
const usual: How = { isLimited: true, hasTaxColumn: false, hasBothFees: false };
const both = screenAnswer(912, { PatPlans: [insured(1), insured(2)] });
const nobodyPays = screenAnswer(912);
const member = screenAnswer(912, { DiscountPlanSub: { DiscountSubNum: 1 }, DiscountPlan: { AnnualMax: 1000 } });
const current = (...Rows: PlannedRow[]) => planAnswer(1, "Active", "Now", { Rows });
const shown = (screen: Screen, plan: Plan, how = usual) => rowsOf(screen, plan, lists, how);

// ---- Groups ----

test("a group for each priority, by its own name, with its sums", () => {
  const rows = shown(
    both,
    current(
      plannedAnswer(1, { Priority: 11, FeeAmt: 230, PatAmt: 60 }),
      plannedAnswer(2, { Priority: 11, FeeAmt: 180, PatAmt: 15 }),
      plannedAnswer(3, { Priority: 12, FeeAmt: 260, PatAmt: 45 }),
      plannedAnswer(4, { FeeAmt: 10, PatAmt: 10 }),
      // A definition that is gone.
      plannedAnswer(5, { Priority: 999, FeeAmt: 20, PatAmt: 20 }),
    ),
  );
  const groups = groupsOf(rows, lists);
  expect(groups.map(({ title, color, rows: own, sum }) => [title, color, own.length, sum.fee, sum.patient])).toEqual([
    ["1", "#c00000", 2, 41000, 7500],
    ["2", undefined, 1, 26000, 4500],
    [noPriority, undefined, 2, 3000, 3000],
  ]);
  expect(groupsOf([], lists)).toEqual([]);
});

test("a saved plan keeps its order, also when a priority comes twice", () => {
  const SavedRows = [11, 12, 11].map((Priority, at) => savedAnswer(at + 1, { Priority }));
  const groups = groupsOf(shown(both, planAnswer(4, "Saved", "Old", { SavedRows })), lists);
  expect(groups.map(({ title }) => title)).toEqual(["1", "2", "1"]);
  expect(new Set(groups.map(({ key }) => key)).size).toBe(3);
});

test("the words of a row come apart: name, facts, limit", () => {
  const row = plannedAnswer(1, {
    TaxAmt: 2,
    Coverages: [
      coverage(1, { DeductibleApplied: 50 }),
      coverage(2, { IsZeroForFrequency: true, FrequencyNote: "Frequency Limitation" }),
    ],
  });
  expect(shown(both, current(row))[0]).toMatchObject({
    name: "Sample filling",
    facts: ["Pri Deduct Applied: $50.00", "Tax Est: 2.00"],
    limit: "Frequency Limitation",
  });
  const saved = planAnswer(4, "Saved", "Old", { SavedRows: [savedAnswer(1, { Descript: "Cap\r\nTyped - by hand" })] });
  expect(shown(both, saved)[0]).toMatchObject({ name: "Cap", facts: ["Typed - by hand"], limit: "" });
});

// ---- Insurance as one column ----

test("who pays: the patient's coverage for a current plan, the plan's own type for a saved one", () => {
  const none = sumOf([]);
  const some = { ...none, first: 100 };
  const now = planAnswer(1, "Active", "Now");
  const old = planAnswer(4, "Saved", "Old");
  const oldDiscount = planAnswer(4, "Saved", "Old", { TPType: "Discount" });
  expect(payerOf(both, now, none, false)).toBe("insurance");
  expect(payerOf(member, now, none, false)).toBe("discountPlan");
  expect(payerOf(nobodyPays, now, none, false)).toBeNull();
  expect(payerOf(member, old, some, false)).toBe("insurance");
  expect(payerOf(both, oldDiscount, some, false)).toBe("discountPlan");
  // With both, the amounts of a current plan are the insurance's, whatever the plan's type says.
  const withBoth = { ...both, DiscountPlanSub: member.DiscountPlanSub };
  expect(payerOf(withBoth, { ...now, TPType: "Discount" }, some, false)).toBe("insurance");
  // Saved when there was insurance, for somebody who has none now.
  expect(payerOf(nobodyPays, old, some, false)).toBe("insurance");
  expect(payerOf(nobodyPays, old, none, false)).toBeNull();
  expect([payerOf(both, now, some, true), payerOf(member, now, some, true)]).toEqual([null, "discountPlan"]);
});

test("one amount for both insurances says its parts, and not billed is not nothing", () => {
  const row = sumOf([]);
  expect(paidFor({ ...row, first: 12000, second: 2000 }, "insurance")).toEqual({
    amount: 14000,
    parts: [
      { name: "Pri Ins", amount: 12000 },
      { name: "Sec Ins", amount: 2000 },
    ],
  });
  expect(paidFor({ ...row, first: 12000 }, "insurance").parts).toEqual([]);
  expect(paidFor({ ...row, allowed: null }, "insurance").amount).toBeNull();
  // Somebody has entered an amount all the same.
  expect(paidFor({ ...row, allowed: null, first: 500 }, "insurance").amount).toBe(500);
  expect(paidFor({ ...row, first: 2400 }, "discountPlan")).toEqual({ amount: 2400, parts: [] });
});

// ---- Estimate ----

const today = "2026-12-31";
const estimate = (screen: Screen, plan: Plan, how = usual, asOf = today) => {
  const rows = shown(screen, plan, how);
  const sum = sumOf(rows);
  const payer = payerOf(screen, plan, sum, false);
  return estimateOf(rows, sum, { plan, payer, isLimited: how.isLimited, asOf, today });
};
const amounts = ({ lines }: ReturnType<typeof estimate>) => lines.map(({ name, amount }) => [name, amount]);

test("fee, insurance and discount lead to the patient's part", () => {
  const plan = current(
    plannedAnswer(1, {
      FeeAmt: 230,
      WriteOff: 20,
      ProcDiscount: 10,
      Coverages: [coverage(1, { InsEst: 120, BaseEst: 160 }), coverage(2, { InsEst: 20, BaseEst: 20 })],
      PatAmt: 60,
      PatAmtWithoutMax: 20,
    }),
    plannedAnswer(2, { FeeAmt: 100, TaxAmt: 5, PatAmt: 105, PatAmtWithoutMax: 105 }),
  );
  const now = estimate(both, plan);
  expect(amounts(now)).toEqual([
    ["Fee", 33000],
    ["Insurance", -14000],
    ["Discount", -3000],
    ["Tax Est", 500],
  ]);
  expect(now).toMatchObject({ patient: 16500, basis: "As of today, with maximum and deductible", trouble: "" });
  expect(now.lines.reduce((rest, { amount }) => rest + amount, 0)).toBe(now.patient);
  const open = estimate(both, plan, { ...usual, isLimited: false }, "2027-02-01");
  expect(open).toMatchObject({
    patient: 12500,
    basis: "As of 02/01/2027, without maximum and deductible",
    trouble: "",
  });
});

test("what lies between the two fees is in the column Discount, and not in the estimate", () => {
  const screen = screenAnswer(912, { PatPlans: [insured(1, "")] });
  const plan = current(plannedAnswer(1, { FeeAmt: 150, CatPercUCR: 200, ProcDiscount: 10, PatAmt: 140 }));
  const how = { ...usual, hasBothFees: true };
  expect(shown(screen, plan, how)[0]?.discount).toBe(6000);
  expect(amounts(estimate(screen, plan, how))).toEqual([
    ["Fee", 15000],
    ["Insurance", 0],
    ["Discount", -1000],
  ]);
  expect(estimate(screen, plan, how).trouble).toBe("");
});

test("a discount plan has its own name, and nobody's line isn't there", () => {
  const row = plannedAnswer(1, { FeeAmt: 120, DiscountPlanAmt: 24, PatAmt: 96 });
  expect(estimate(member, current(row))).toMatchObject({ basis: "As of today", trouble: "" });
  expect(amounts(estimate(member, current(row)))).toEqual([
    ["Fee", 12000],
    ["DPlan", -2400],
  ]);
  expect(amounts(estimate(nobodyPays, current(plannedAnswer(1, { FeeAmt: 90, PatAmt: 90 }))))).toEqual([["Fee", 9000]]);
});

test("when the lines don't add up it is said, and the patient's part is still the API's", () => {
  // 100 of fee, 130 expected: the patient's part is never below 0.
  const over = plannedAnswer(1, { FeeAmt: 100, Coverages: [coverage(1, { InsEst: 130 })], PatAmt: 0 });
  const plain = plannedAnswer(2, { FeeAmt: 50, PatAmt: 50 });
  const now = estimate(both, current(over, plain));
  expect(now.patient).toBe(5000);
  expect(now.trouble).toContain("For 1 procedure more is expected than the fee");
  // Two faults that cancel each other are found all the same.
  const SavedRows = [savedAnswer(1, { FeeAmt: 100, PatAmt: 90 }), savedAnswer(2, { FeeAmt: 100, PatAmt: 110 })];
  const saved = estimate(both, planAnswer(4, "Saved", "Old", { DateTP: "2026-06-14", SavedRows }));
  expect(saved).toMatchObject({ patient: 20000, basis: "As saved on 06/14/2026" });
  expect(saved.trouble).toContain("The amounts of 2 procedures don't add up");
});

// ---- Benefits ----

const left = {
  PatPlanNum: 31,
  FamilyAnnualMax: 3000,
  FamilyDeductible: null,
  AnnualMax: 1500,
  Deductible: 50,
  DeductibleRemaining: 0,
  Remaining: 1050,
  PendingInsEst: 160,
  InsUsed: 290,
};
const cards = (more: Partial<typeof left>) =>
  benefitCards(screenAnswer(1, { Summary: { Coverages: [{ ...left, ...more }], DiscountPlanUsed: null } }));

test("what is left of the maximum, whether the deductible is met, and everything else behind it", () => {
  const [card] = cards({});
  expect(card?.title).toBe("Primary");
  expect(card?.main[0]).toMatchObject({ name: "Annual Max", amount: 105000, says: "left" });
  expect(card?.main[0]?.used).toBeCloseTo(0.3);
  expect(card?.main[1]).toMatchObject({ name: "Deductible", says: "met" });
  expect(card?.more.map(({ name, amount }) => [name, amount])).toEqual([
    ["Family Annual Max", 300000],
    ["Annual Max", 150000],
    ["Deductible", 5000],
    ["Ded Remaining", 0],
    ["Ins Used", 29000],
    ["Pending", 16000],
    ["Remaining", 105000],
  ]);
  expect(cards({ DeductibleRemaining: 20 })[0]?.main[1]).toMatchObject({ amount: 2000, says: "left" });
});

test("no maximum, a maximum of nothing, and no deductible", () => {
  const none = cards({ AnnualMax: null, Remaining: null, Deductible: null, DeductibleRemaining: null } as never)[0]
    ?.main;
  expect(none?.map(({ says, amount, used }) => [says, amount, used])).toEqual([
    ["none", null, null],
    ["none", null, null],
  ]);
  expect(cards({ AnnualMax: 0, Remaining: 0 })[0]?.main[0]).toMatchObject({ amount: 0, says: "left", used: 1 });
  expect(cards({ Deductible: 0 })[0]?.main[1]?.says).toBe("none");
  expect(benefitCards(nobodyPays)).toEqual([]);
});

test("the discount plan", () => {
  const card = (AnnualMax: number, DiscountPlanUsed: number | null) =>
    benefitCards({ ...member, DiscountPlan: { AnnualMax }, Summary: { Coverages: [], DiscountPlanUsed } })[0];
  expect(card(1000, 250)?.main[0]).toMatchObject({ amount: 75000, says: "left", used: 0.25 });
  expect(card(-1, 250)).toMatchObject({ main: [{ says: "none" }], more: [{ name: "Adj Used", amount: 25000 }] });
  expect(card(1000, null)).toMatchObject({ main: [{ says: "none" }], more: [] });
});

// ---- Columns ----

const ids = (columns: ReturnType<typeof columnChoices>, isShown?: boolean) =>
  columns.filter((column) => isShown === undefined || column.isShown === isShown).map(({ id }) => id);

test("three columns show first, and the others are offered", () => {
  const columns = columnChoices([], "insurance");
  expect(ids(columns)).toEqual(["Fee", "Allowed", insurance, "Pri Ins", "Sec Ins", "Discount", "Pat"]);
  expect(ids(columns, true)).toEqual(["Fee", insurance, "Pat"]);
  expect(columns.find(({ id }) => id === insurance)?.hint).toBe("Pri Ins and Sec Ins");
  expect(columns.find(({ id }) => id === "Pat")).toMatchObject({ title: "Patient", hint: "Pat" });
  expect(ids(columnChoices([], "discountPlan"))).toEqual(["Fee", insurance, "Discount", "Pat"]);
  expect(columnChoices([], "discountPlan")[1]).toMatchObject({ title: "DPlan", hint: "Discount plan" });
  expect(ids(columnChoices([], null))).toEqual(["Fee", "Discount", "Pat"]);
});

test("the practice's Display Fields: what there is, its order, its names, and what it added shows", () => {
  const { fields } = listsFor({}, ["Pat", "Prov", "Code", "Description", "Sec Ins", "Discount"]);
  const columns = columnChoices(fields, "insurance");
  expect(columns.map(({ id, title, isShown }) => [id, title, isShown])).toEqual([
    ["Pat", "Patient pays", true],
    ["Prov", "Prov", true],
    [insurance, "Insurance", true],
    ["Sec Ins", "Sec Ins", false],
    ["Discount", "Discount", false],
  ]);
  expect([...partsOfRow(fields)]).toEqual(["Code", "Description"]);
  expect(partsOfRow([]).has("Tth")).toBe(true);
});

test("a person's choice wins over both", () => {
  const person = { shown: { Fee: false, Discount: true }, order: ["Pat", "Discount"] };
  const columns = columnChoices([], "insurance", person);
  expect(ids(columns, true)).toEqual([insurance, "Pat", "Discount"]);
  // What isn't there for this plan is no harm, and comes back with it.
  expect(ids(columnChoices([], null, { shown: { Allowed: true } }), true)).toEqual(["Fee", "Pat"]);
});

test("the letters of the columns are marks at the name, as far as the practice has the columns", () => {
  const row = { isDone: true, isSubstituted: true, appointment: "U" } as const;
  const texts = (names: string[]) => marksOf(row, partsOfRow(listsFor({}, names).fields)).map(({ text }) => text);
  expect(texts(["Done", "Sub", "Appt"])).toEqual(["Done", "Sub", "U"]);
  expect(texts(["Appt"])).toEqual(["U"]);
  // Unless the practice chose it, the column Appt isn't there.
  expect(marksOf(row, partsOfRow([])).map(({ text }) => text)).toEqual(["Done", "Sub"]);
  expect(marksOf({ isDone: false, isSubstituted: false, appointment: "" }, partsOfRow([]))).toEqual([]);
  expect(ids(columnChoices(listsFor({}, ["Appt", "Fee"]).fields, null))).toEqual(["Fee"]);
});

test("a row Total when more shows than the card Estimate adds up", () => {
  expect(hasTotalRow(columnChoices([], "insurance"))).toBe(false);
  expect(hasTotalRow(columnChoices([], "insurance", { shown: { Pat: false } }))).toBe(false);
  expect(hasTotalRow(columnChoices([], "insurance", { shown: { Allowed: true } }))).toBe(true);
});

// ---- Plans ----

test("plans by their own heading, with what the old list had in columns", () => {
  const name = () => "Sample, Anna";
  const plans = [
    planAnswer(1, "Active", "Active Treatment Plan"),
    planAnswer(2, "Inactive", "Unassigned", { IsUnassigned: true }),
    planAnswer(3, "Saved", "Crown option", { DateTP: "2026-06-14", IsSignedByPatient: true, IsSignedByPractice: true }),
    planAnswer(4, "Saved", "Filling", {
      DateTP: "2026-06-14",
      DateTDeclined: "2026-06-15T10:00:00-07:00",
      TreatPlanNumChosen: 3,
      ResponsPartyName: { PatNum: 8, LName: "Sample", FName: "Anna", MiddleI: "", Preferred: "" },
    }),
  ];
  const { isMenu, plans: shownPlans } = planChoices(plans, name);
  expect(isMenu).toBe(false);
  expect(shownPlans.map(({ title, mark }) => [title, mark])).toEqual([
    ["Active Treatment Plan", null],
    ["Unassigned", null],
    ["Crown option", "signed"],
    ["Filling", "declined"],
  ]);
  expect(shownPlans[2]?.about).toBe("Saved, 06/14/2026, signed by the patient, signed by the practice");
  expect(shownPlans[3]?.about).toBe(
    "Saved, 06/14/2026, declined 06/15/2026, chose Crown option, Resp Party Sample, Anna",
  );
});

test("more than five are a menu, and no two have the same title", () => {
  const plan = (TreatPlanNum: number, Heading: string, DateTP: string | null) =>
    planAnswer(TreatPlanNum, DateTP ? "Saved" : "Inactive", Heading, { DateTP });
  const plans = [
    plan(1, "", null),
    plan(2, "Option", null),
    plan(3, "Option", null),
    plan(4, "Option", "2026-06-14"),
    plan(5, "Option", "2026-06-14"),
    plan(6, "Option", "2026-07-01"),
  ];
  const choices = planChoices(plans, () => "");
  expect(choices.isMenu).toBe(true);
  expect(planChoices(plans.slice(1), () => "").isMenu).toBe(false);
  expect(choices.plans.map(({ title }) => title)).toEqual([
    "Inactive",
    "Option",
    "Option (2)",
    "Option 06/14/2026",
    "Option 06/14/2026 (2)",
    "Option 07/01/2026",
  ]);
});
