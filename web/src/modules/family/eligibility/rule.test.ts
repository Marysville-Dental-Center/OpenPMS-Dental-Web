// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import type { BenefitLists } from "../plan/benefits";
import type { Benefit } from "../plan/draft";
import {
  againstIt,
  type CodeLists,
  effectOf,
  excludesWhat,
  ownedBy,
  takenOver,
  widerAgainst,
  widerWords,
} from "./rule";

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

test("a percentage without a period is for the plan's line whatever its period, which stays", () => {
  const yearly: Benefit = { ...fillings, TimePeriod: "CalendarYear" };
  const taken = plan({ CovCatNum: 2, Percent: 50 });
  expect(effectOf(taken, [yearly], lists)).toEqual({ kind: "changes", now: yearly });
  expect(takenOver([taken], [yearly], lists)).toMatchObject([
    { BenefitNum: 7, Percent: 50, TimePeriod: "CalendarYear" },
  ]);
  expect(effectOf({ ...taken, Percent: 80 }, [yearly], lists)).toEqual({ kind: "same", now: yearly });

  // A period that the answer names has to match.
  const named: Benefit = { ...taken, TimePeriod: "ServiceYear" };
  expect(effectOf(named, [yearly], lists)).toEqual({ kind: "adds", now: [], near: [yearly] });
  expect(effectOf({ ...named, TimePeriod: "CalendarYear" }, [yearly], lists).kind).toBe("changes");

  // Two that differ only in the period are several: none of them is picked.
  const two = [yearly, { ...yearly, BenefitNum: 9, TimePeriod: "Lifetime" as const, Percent: 50 }];
  expect(effectOf(taken, two, lists)).toEqual({ kind: "adds", now: two, near: [] });
  expect(takenOver([taken], two, lists)).toEqual([...two, taken]);

  // For a limit the period counts.
  const limit: Benefit = { ...deductible, BenefitType: "Limitations", TimePeriod: "None" };
  expect(effectOf(limit, [{ ...limit, TimePeriod: "Lifetime" }], lists)).toMatchObject({ kind: "adds", now: [] });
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

test("Excluded and a percentage for the same work stand against each other, whatever the period and the persons", () => {
  const excluded: Benefit = { BenefitType: "Exclusions", CovCatNum: 2, CoverageLevel: "Individual" };
  expect(effectOf(excluded, [fillings], lists)).toEqual({ kind: "adds", now: [], near: [] });
  expect(againstIt(excluded, [deductible, fillings], lists)).toEqual([fillings]);
  expect(againstIt(fillings, [deductible, excluded], lists)).toEqual([excluded]);
  expect(againstIt(excluded, [excluded, { ...fillings, CovCatNum: 3 }], lists)).toEqual([]);
  expect(againstIt(deductible, [excluded, fillings], lists)).toEqual([]);
  expect([0, 1, 2].map((CovCatNum) => excludesWhat({ ...excluded, CovCatNum }, lists))).toEqual([
    "nothing",
    "general",
    null,
  ]);
  // Without any kind of work it excludes nothing.
  const all: Benefit = { ...fillings, CovCatNum: 1 };
  expect(againstIt(all, [{ ...excluded, CovCatNum: 0 }], lists)).toEqual([]);
  expect(againstIt(all, [{ ...excluded, CovCatNum: 1 }], lists)).toHaveLength(1);
  // For single teeth only: the percentage holds for the others.
  expect(againstIt(fillings, [{ ...excluded, ToothRange: "2,15" }], lists)).toEqual([]);
});

test("Excluded wins over a percentage for a part of its work, and nothing is said where the codes don't tell", () => {
  const codes = {
    ...lists,
    CovSpans: [
      { CovCatNum: 1, FromCode: "EX000", ToCode: "EX999" },
      { CovCatNum: 2, FromCode: "EX200", ToCode: "EX299" },
      { CovCatNum: 3, FromCode: "EX270", ToCode: "EX279" },
    ],
    ProcedureCodes: ["EX100", "EX210", "EX220", "EX271"].map((ProcCode, at) => ({ CodeNum: at + 1, ProcCode })),
    CodeGroups: ["EX210-EX219,ex220", "EX100-EX210", "EX210-EX2", ""].map((ProcCodes, at) => ({
      CodeGroupNum: at + 1,
      ProcCodes,
      GroupName: `Group ${at + 1}`,
    })),
  } as unknown as CodeLists;
  const excluded: Benefit = { BenefitType: "Exclusions", CoverageLevel: "None", CovCatNum: 2 };
  const percent = (work: Partial<Benefit>) => plan({ Percent: 50, ...work });
  const crowns = percent({ CovCatNum: 3 });
  const one = percent({ CodeNum: 2 });
  const group = percent({ CodeGroupNum: 1 });
  const all = [fillings, crowns, one, group, percent({ CodeNum: 1 }), percent({ CovCatNum: 1 }), deductible];
  expect(widerAgainst(excluded, all, codes)).toEqual([crowns, one, group]);
  for (const part of [crowns, one, group]) expect(widerAgainst(part, [excluded, fillings], codes)).toEqual([excluded]);
  // A group over the edge, one that can't be read, an empty one, and a code that the practice doesn't have.
  const unclear = [{ CodeGroupNum: 2 }, { CodeGroupNum: 3 }, { CodeGroupNum: 4 }, { CodeNum: 77 }, { CovCatNum: 8 }];
  expect(widerAgainst(excluded, unclear.map(percent), codes)).toEqual([]);
  expect(widerAgainst({ ...excluded, CovCatNum: 0, CodeGroupNum: 3 }, all, codes)).toEqual([]);
  // For single teeth, and without the ranges of the categories.
  expect(widerAgainst({ ...excluded, ToothRange: "2" }, all, codes)).toEqual([]);
  expect(widerAgainst(excluded, all, { ...codes, CovSpans: [] })).toEqual([]);
  const broken = { CovSpanNum: 9, CovCatNum: 2, FromCode: "EX299", ToCode: "EX200" };
  expect(widerAgainst(excluded, all, { ...codes, CovSpans: [...codes.CovSpans, broken] })).toEqual([]);
  expect(widerWords(excluded, [], [], codes)).toBeUndefined();
  expect(widerWords(excluded, [group], [one], codes)).toMatch(
    /in the plan: Group 1 50%; in the answer: EX210 50%\. Excluded wins/,
  );
});

test("a dependent's line is for that patient alone, unless it is the family's", () => {
  const own = { isDependent: true, isForPatient: true, name: "Sam Example" };
  expect(ownedBy(deductible, { ...own, isDependent: false })).toEqual({ benefit: deductible });
  expect(ownedBy(deductible, own)).toEqual({ benefit: { ...deductible, IsPatientOwn: true } });
  const ofFamily: Benefit = { ...deductible, CoverageLevel: "Family" };
  expect(ownedBy(ofFamily, { ...own, isForPatient: false })).toEqual({ benefit: ofFamily });
  expect(ownedBy(deductible, { ...own, isForPatient: false })).toEqual({ why: "It is for Sam Example alone." });
});
