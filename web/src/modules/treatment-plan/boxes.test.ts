// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { boxesThere, type Coverages, firstShow, opened, planClicked, shownFor, switched } from "./boxes";
import { type Amounts, sumOf } from "./rows";

const nobody: Coverages = { hasInsurance: false, hasDiscountPlan: false, isInsuranceHidden: false };
const insured = { ...nobody, hasInsurance: true };
const member = { ...nobody, hasDiscountPlan: true };
const sum = (more: Partial<Amounts> = {}) => ({ ...sumOf([]), ...more });
const first = firstShow(true);

test("at opening, insurance estimates follow what the patient has", () => {
  expect(opened(first, insured).boxes.insurance).toBe(true);
  expect(opened(first, member).boxes.insurance).toBe(true);
  expect(opened(opened(first, insured), nobody).boxes.insurance).toBe(false);
  // Without the fees they don't come on by themselves for insurance.
  const withoutFees = switched(opened(first, nobody), "fees", false);
  expect(opened(withoutFees, insured).boxes.insurance).toBe(false);
  expect(opened(withoutFees, member).boxes.insurance).toBe(true);
});

test("Fees takes the others along", () => {
  const off = switched(opened(first, insured), "fees", false);
  expect(off.boxes).toEqual({
    limits: true,
    fees: false,
    insurance: false,
    discount: false,
    subtotals: false,
    totals: false,
    completed: true,
  });
  expect(switched(off, "fees", true).boxes).toEqual(opened(first, insured).boxes);
});

test("what somebody switched by hand stays, whatever the rule says", () => {
  const off = switched(opened(first, insured), "insurance", false);
  expect(opened(off, insured).boxes.insurance).toBe(false);
  expect(planClicked(off, sum({ first: 100 }), insured).boxes.insurance).toBe(false);
  expect(switched(switched(off, "fees", false), "fees", true).boxes).toMatchObject({
    insurance: false,
    discount: true,
  });
  const on = switched(off, "insurance", true);
  expect(opened(on, nobody).boxes.insurance).toBe(true);
});

test("a click on a plan shows what it has amounts for", () => {
  const show = opened(first, nobody);
  expect(planClicked(show, sum(), nobody).boxes.insurance).toBe(false);
  for (const amount of ["first", "second", "allowed"])
    expect(planClicked(show, sum({ [amount]: 1 }), nobody).boxes.insurance).toBe(true);
  expect(planClicked(show, sum({ allowed: null }), nobody).boxes.insurance).toBe(false);
});

test("Discount is off for a plan without any, and back for one with it", () => {
  const show = opened(first, insured);
  expect(shownFor(show, sum()).discount).toBe(false);
  expect(shownFor(show, sum({ discount: 500 })).discount).toBe(true);
  expect(shownFor(switched(show, "discount", true), sum()).discount).toBe(true);
  expect(shownFor(switched(show, "discount", false), sum({ discount: 500 })).discount).toBe(false);
});

test("a practice without insurance has no boxes for it", () => {
  const names = (coverages: Coverages, isMedical = false) => boxesThere(coverages, isMedical).map(([box]) => box);
  expect(names(insured)).toEqual(["limits", "fees", "insurance", "discount", "subtotals", "totals", "completed"]);
  expect(names(nobody)).not.toContain("limits");
  const hidden = { ...insured, isInsuranceHidden: true };
  expect(names(hidden, true)).toEqual(["fees", "discount", "subtotals", "totals"]);
  expect(opened(first, hidden).boxes.insurance).toBe(false);
  expect(planClicked(opened(first, hidden), sum({ first: 1 }), hidden).boxes.insurance).toBe(false);
});
