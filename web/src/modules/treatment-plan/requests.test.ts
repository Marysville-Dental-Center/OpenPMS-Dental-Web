// SPDX-License-Identifier: AGPL-3.0-or-later

import { expect, test } from "vitest";
import { insured, listsFor, planAnswer, plannedAnswer, savedAnswer, screenAnswer } from "./invented";
import { firstOf } from "./preAuthorizing";
import {
  deleteBody,
  deleteQuestion,
  discountBody,
  discountPreview,
  insurancesOf,
  plannedAlready,
  preAuthBody,
  priorityBack,
  priorityBody,
  prioritySaid,
  readPercent,
  savedHeading,
  savedOtherwise,
  savePlanBody,
  skippedLines,
} from "./requests";
import { rowsOf } from "./rows";

const lists = listsFor();
const plan = planAnswer(2, "Active", "Now", {
  Rows: [
    plannedAnswer(1, { Priority: 11, FeeAmt: 33.35, PatAmt: 20.1, ETag: '"a"' }),
    plannedAnswer(2, { CodeNum: 2, Priority: 12, FeeAmt: 180, PatAmt: 0.2, ETag: '"b"', ProcDiscount: 18 }),
    plannedAnswer(3, { CodeNum: 2, PlannedAptNum: 70 }),
  ],
});
const screen = screenAnswer(912, { PatPlans: [insured(1)], TreatPlans: [plan] });
const how = { isLimited: true, hasTaxColumn: false, hasBothFees: false };
const rows = rowsOf(screen, plan, lists, how, false).toSorted((one, other) => one.key - other.key);

test("a priority is sent for those that don't have it, and not at all when all have it", () => {
  const Body = priorityBody(912, plan, rows, 12);
  expect(Body).toEqual({ PatNum: 912, Priority: 12, Plans: [{ TreatPlanNum: 2, ProcNums: [1, 3] }] });
  expect(Body && prioritySaid(Body, "2")).toBe("2 procedures: 2");
  expect(priorityBody(912, plan, rows.slice(1, 2), 12)).toBeNull();
  expect(priorityBody(912, plan, rows, null)?.Priority).toBeNull();
});

test("the way back gives each its own, but not where somebody has set another meanwhile", () => {
  const after = { Rows: [1, 2, 3].map((number) => plannedAnswer(number, { Priority: number === 3 ? 13 : 12 })) };
  expect(priorityBack(912, plan, rows, 12, after)).toEqual([
    { PatNum: 912, Priority: 11, Plans: [{ TreatPlanNum: 2, ProcNums: [1] }] },
  ]);
  const all = { Rows: [1, 2, 3].map((number) => plannedAnswer(number, { Priority: 12 })) };
  expect(priorityBack(912, plan, rows, 12, all).map((Body) => Body.Priority)).toEqual([11, null]);
  // A saved plan's rows are known by the procedure that they are copies of.
  const copies = { SavedRows: [savedAnswer(50, { ProcNumOrig: 1, Priority: 12 })] };
  expect(priorityBack(912, plan, rows, 12, copies)).toHaveLength(1);
  expect(priorityBack(912, plan, rows, 12, undefined)).toEqual([]);
});

test("a percent is a number, and nothing else", () => {
  expect(["10", " 12.5 ", "10 %", ".5", "0", "-5"].map((text) => readPercent(text).value)).toEqual([
    "10",
    "12.5",
    "10",
    ".5",
    "0",
    "-5",
  ]);
  for (const text of ["", "ten", "1,5", "1.2.3", "%", "."]) expect(readPercent(text).fault).toContain("invalid");
});

test("what a discount comes to is rounded for each procedure, half a cent up", () => {
  // The example of the API's description: 10 percent of 33.35 is 3.34.
  expect(discountPreview(rows.slice(0, 1), plan, "10").discount).toBe(334);
  expect(discountPreview(rows, plan, "10")).toEqual({
    procedures: 3,
    fees: 21335,
    discount: 2134,
    isOver: true,
    clears: false,
  });
  expect(discountPreview(rows, plan, "12.5").discount).toBe(417 + 2250);
  expect(discountPreview(rows, plan, ".0")).toMatchObject({ discount: 0, clears: true });
});

test("discounts and deletions carry the version of each procedure that has one", () => {
  expect(discountBody(plan, rows, "12.5", { discount_exists: "Yes" })).toEqual({
    ProcNums: [1, 2, 3],
    Percent: 12.5,
    ETags: { 1: '"a"', 2: '"b"' },
    Answers: { discount_exists: "Yes" },
  });
  expect(deleteBody(plan, rows.slice(1))).toEqual({
    ProcNums: [2, 3],
    Source: "TreatmentPlan",
    ETags: { 2: '"b"' },
  });
});

test("the question names one procedure, and counts several", () => {
  expect(deleteQuestion(rows.slice(0, 1))).toBe("Delete EX001 Sample filling from the treatment plan?");
  expect(deleteQuestion(rows)).toBe("Delete 3 procedures from the treatment plan?");
});

test("what wasn't deleted is said by its reason, each once", () => {
  const skip = (ProcNum: number, Reason: "Completed" | "Payments" | "Refused", Detail = "") => ({
    ProcNum,
    Reason,
    Detail,
  });
  const skipped = [
    skip(1, "Payments"),
    skip(2, "Refused", "It is on a claim."),
    skip(3, "Payments"),
    skip(4, "Completed"),
  ];
  expect(skippedLines(skipped, rows)).toEqual([
    "Not allowed to delete completed procedures from here. 1 item(s) skipped.",
    "Not allowed to delete TP procedures with payments attached. 2 item(s) skipped.",
    "Not deleted: 1 item(s) skipped.",
    "EX002: It is on a claim.",
  ]);
  expect(skippedLines([{ ProcNum: 1, Reason: "Newer" as never, Detail: "Another reason." }], rows)).toEqual([
    "EX001: Another reason.",
  ]);
  expect(skippedLines([], rows)).toEqual([]);
});

test("a saved plan gets a number while another has its heading", () => {
  const saved = (...names: string[]) => names.map((name, at) => planAnswer(10 + at, "Saved", name));
  expect(savedHeading("Now", [plan])).toBe("Now");
  expect(savedHeading("Now", saved("Now"))).toBe("Now (1)");
  expect(savedHeading("Now", saved("Now", "Now (1)"))).toBe("Now (2)");
  expect(savedHeading("Now (4)", saved("Now (4)"))).toBe("Now (5)");
});

test("Save TP sends the procedures that show and the sum that shows, and no amounts to be stored", () => {
  expect(savePlanBody(rows, " Crown first ")).toEqual({
    Heading: "Crown first",
    ProcNums: [1, 2, 3],
    // 20.1 and 0.2 as numbers are 20.3 and a little more.
    ExpectedPatAmt: 20.3,
  });
});

test("what can't be saved as it shows says what to change", () => {
  expect(savedOtherwise({ AsOf: "2026-12-31" }, "2026-12-31", true)).toBeUndefined();
  expect(savedOtherwise({ AsOf: "2026-12-31" }, "2026-12-31", false)).toContain("Turn them on");
  expect(savedOtherwise({ AsOf: "2027-01-31" }, "2026-12-31", true)).toContain("Set the day");
  expect(savedOtherwise({ AsOf: "2027-01-31" }, "2026-12-31", false)).toContain("Set both");
});

test("with one insurance nobody is asked; otherwise the patient's own stand first", () => {
  const sub = (InsSubNum: number, more = {}) => ({
    InsSubNum,
    PlanNum: InsSubNum + 100,
    Subscriber: 912,
    SubscriberName: null,
    CarrierNum: 41,
    CarrierName: "Sample Insurance",
    ClaimFormNum: null,
    IsMedical: false,
    DateEffective: null,
    DateTerm: null,
    IsOfPatient: true,
    PatPlanCount: 1,
    IsPlanGone: false,
    IsPlanHidden: false,
    ...more,
  });
  const own = (InsSubNum: number, Ordinal: number) => ({
    PatPlanNum: 30 + Ordinal,
    Ordinal,
    InsSubNum,
    Relationship: "Spouse" as const,
  });
  const answer = (PatPlans: ReturnType<typeof own>[], ...InsSubs: ReturnType<typeof sub>[]) => ({
    PatNum: 912,
    PatPlans,
    InsSubs,
    Covers: {} as never,
    ServerDateTime: "2026-12-31T18:00:00Z",
  });
  const one = insurancesOf(answer([own(1, 1)], sub(3, { IsOfPatient: false }), sub(1)));
  expect(one.only).toMatchObject({ InsSubNum: 1, PlanNum: 101, relationship: "Spouse" });
  const two = insurancesOf(
    answer([own(2, 2), own(1, 1)], sub(3, { IsOfPatient: false }), sub(2), sub(1), sub(4, { IsPlanGone: true })),
  );
  expect(two.only).toBeNull();
  expect(two.all.map((choice) => choice.InsSubNum)).toEqual([1, 2, 3]);
  // One whose subscription is gone can't be taken, though it is the only one.
  expect(insurancesOf(answer([own(9, 1)], sub(3))).only).toBeNull();
});

test("a preauthorization goes without the laboratory's rows, which come along by themselves", () => {
  const lab = { ...rows[1], key: 9, ProcNum: 9, ownerNum: 2 } as (typeof rows)[number];
  const insurance = { PlanNum: 21, InsSubNum: 121, relationship: "Self" };
  expect(preAuthBody(912, [...rows.slice(0, 2), lab], insurance, { zero_fee_procedures: "Yes" })).toEqual({
    PatNum: 912,
    ProcNums: [1, 2],
    ClaimType: "PreAuth",
    PlanNum: 21,
    InsSubNum: 121,
    PatRelat: "Self",
    Source: "TreatPlan",
    Answers: { zero_fee_procedures: "Yes" },
  });
});

test("one on a planned appointment stands in the way of another", () => {
  expect(plannedAlready(plan, rows.slice(0, 2))).toBe(false);
  expect(plannedAlready(plan, rows)).toBe(true);
});

test("in Canada the first procedures go on a preauthorization with their lab fees, which don't count", () => {
  const row = (ProcNum: number, ownerNum: number | null = null) => ({ ProcNum, ownerNum });
  const rows = [row(1), row(11, 1), row(2), row(3), row(33, 3)];
  expect(firstOf(rows, 2).map(({ ProcNum }) => ProcNum)).toEqual([1, 11, 2]);
  expect(firstOf(rows, 7)).toEqual(rows);
});
