// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import type { BenefitLists } from "../plan/benefits";
import type { Benefit } from "../plan/draft";
import { effectOf, ownedBy, takenOver } from "./rule";

const lists = {
  CovCats: ["General", "Restorative", "Crowns"].map((EbenefitCat, at) => ({
    CovCatNum: at + 1,
    CovOrder: at,
    EbenefitCat,
    IsHidden: false,
  })),
  CodeGroups: [],
} as unknown as BenefitLists;
const plan = (more: Partial<Benefit>): Benefit => ({ BenefitType: "CoInsurance", CoverageLevel: "None", ...more });
const fillings = plan({ BenefitNum: 7, CovCatNum: 2, Percent: 80, YearlyMaximum: "Separate" });
const deductible = plan({
  BenefitNum: 8,
  BenefitType: "Deductible",
  MonetaryAmt: 50,
  TimePeriod: "CalendarYear",
  CoverageLevel: "Individual",
});

test("the one line of the same thing takes the new value and keeps everything else", () => {
  const taken = plan({ CovCatNum: 2, Percent: 50 });
  expect(effectOf(taken, [deductible, fillings], lists)).toEqual({ kind: "changes", now: fillings });
  expect(takenOver([taken], [deductible, fillings], lists)).toEqual([
    deductible,
    { ...fillings, Percent: 50, MonetaryAmt: null, Quantity: 0 },
  ]);
});

test("the same value changes nothing, and no category is the same as General", () => {
  const taken: Benefit = { ...deductible, CovCatNum: 1 };
  expect(effectOf(taken, [deductible], lists)).toEqual({ kind: "same", now: deductible });
  expect(takenOver([taken], [deductible], lists)).toEqual([deductible]);
});

test("none or several of the same thing: it is added, and nothing is removed", () => {
  const crowns = plan({ CovCatNum: 3, Percent: 50 });
  expect(effectOf(crowns, [fillings], lists)).toEqual({ kind: "adds", now: [], near: [] });
  expect(takenOver([crowns], [fillings], lists)).toEqual([fillings, crowns]);
  const twice = [fillings, { ...fillings, BenefitNum: 9, Percent: 70 }];
  const taken = plan({ CovCatNum: 2, Percent: 50 });
  expect(effectOf(taken, twice, lists)).toEqual({ kind: "adds", now: twice, near: [] });
  expect(takenOver([taken], twice, lists)).toEqual([...twice, taken]);
});

test("one thing that differs makes it another line, and what is near is named", () => {
  const taken: Benefit = { ...deductible, MonetaryAmt: 75 };
  const others: Partial<Benefit>[] = [
    { TimePeriod: "ServiceYear" },
    { CoverageLevel: "None" },
    { QuantityQualifier: "Visits" },
    { CoverageLevel: "Family" },
    { BenefitType: "Limitations" },
    { CovCatNum: 2 },
    { CodeNum: 5 },
    { CodeGroupNum: 5 },
    { IsPatientOwn: true },
    { TreatArea: "Quad" },
    { ToothRange: "1-5" },
  ];
  const near = others.map((more) => {
    const stored = { ...deductible, ...more };
    const effect = effectOf(taken, [stored], lists);
    expect(effect).toMatchObject({ kind: "adds", now: [] });
    return effect.kind === "adds" && effect.near.length;
  });
  expect(near).toEqual([1, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0]);
});

test("a dependent's line is for that patient alone, unless it is the family's", () => {
  const own = { isDependent: true, isForPatient: true, name: "Sam Example" };
  expect(ownedBy(deductible, { ...own, isDependent: false })).toEqual({ benefit: deductible });
  expect(ownedBy(deductible, own)).toEqual({ benefit: { ...deductible, IsPatientOwn: true } });
  const ofFamily: Benefit = { ...deductible, CoverageLevel: "Family" };
  expect(ownedBy(ofFamily, { ...own, isForPatient: false })).toEqual({ benefit: ofFamily });
  expect(ownedBy(deductible, { ...own, isForPatient: false })).toEqual({ why: "It is for Sam Example alone." });
});
