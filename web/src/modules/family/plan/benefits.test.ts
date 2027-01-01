// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import {
  ageRows,
  type BenefitLists,
  type Box,
  benefitFault,
  boxValue,
  codesOfGroup,
  finished,
  frequencyOf,
  frequencyRows,
  inYear,
  isLimitOfItsOwn,
  newFrequency,
  notSimple,
  otherRows,
  put,
  readTeeth,
  setBox,
  subjectOf,
  toStore,
  withFrequency,
  yearlyOfNew,
} from "./benefits";
import type { Benefit } from "./draft";

const categories = [
  "General",
  "Diagnostic",
  "DiagnosticXRay",
  "RoutinePreventive",
  "Restorative",
  "Endodontics",
  "Periodontics",
  "OralSurgery",
  "Crowns",
  "Prosthodontics",
  "MaxillofacialProsth",
  "Accident",
  "Orthodontics",
];
const lists = {
  CovCats: categories.map((EbenefitCat, at) => ({
    CovCatNum: at + 1,
    Description: EbenefitCat,
    EbenefitCat,
    CovOrder: at,
    IsHidden: false,
  })),
  CodeGroups: [
    { CodeGroupNum: 1, GroupName: "Exam", ItemOrder: 1, ShowInFrequency: true, ShowInAgeLimit: false },
    { CodeGroupNum: 2, GroupName: "Sealant", ItemOrder: 0, ShowInFrequency: false, ShowInAgeLimit: true },
    { CodeGroupNum: 3, GroupName: "Old", ItemOrder: 2, IsHidden: true, ShowInFrequency: true },
  ],
} as unknown as BenefitLists;
const plain = { MonetaryAmt: null, Percent: null, Quantity: 0, QuantityQualifier: "None" } as const;
const max: Benefit = {
  ...plain,
  BenefitNum: 1,
  BenefitType: "Limitations",
  CoverageLevel: "Individual",
  TimePeriod: "CalendarYear",
  MonetaryAmt: 1500,
};
const crowns: Benefit = {
  ...plain,
  BenefitNum: 2,
  BenefitType: "CoInsurance",
  CoverageLevel: "None",
  TimePeriod: "CalendarYear",
  CovCatNum: 9,
  Percent: 50,
};
const exams: Benefit = {
  ...newFrequency(1),
  BenefitNum: 3,
  Quantity: 2,
  QuantityQualifier: "NumberOfServices",
  TimePeriod: "CalendarYear",
};
const all = [max, crowns, exams];
const given = { stored: all, lists, MonthRenew: 0 };
const annual: Box = { kind: "max", level: "Individual" };
const crownPercent: Box = { kind: "percent", category: "Crowns" };
const crownWait: Box = { kind: "wait", category: "Crowns" };

test("a box shows its benefit, and nothing where there is none", () => {
  expect(boxValue(annual, all, lists)).toBe(1500);
  expect(boxValue(crownPercent, all, lists)).toBe(50);
  expect(boxValue({ kind: "max", level: "Family" }, all, lists)).toBeNull();
  // A patient's own benefit is no box of the plan.
  expect(boxValue(annual, [{ ...max, IsPatientOwn: true }], lists)).toBeNull();
});

test("an emptied box takes its benefit away, and filled again it is the stored one", () => {
  const without = setBox(annual, null, all, given);
  expect(without).toEqual([crowns, exams]);
  expect(setBox(annual, 2000, without, given)).toContainEqual({ ...max, MonetaryAmt: 2000 });
  expect(setBox(annual, 2000, all, given)[0]).toEqual({ ...max, MonetaryAmt: 2000 });
});

test("a new benefit has what its box stands for, in the plan's year", () => {
  const [made] = setBox({ kind: "deductible", level: "Family", category: "Diagnostic" }, 25, [], {
    stored: [],
    lists,
    MonthRenew: 7,
  });
  expect(made).toMatchObject({
    BenefitType: "Deductible",
    CovCatNum: 2,
    CoverageLevel: "Family",
    TimePeriod: "ServiceYear",
    MonetaryAmt: 25,
  });
  const [lifetime] = setBox({ kind: "ortho max" }, 1000, [], { ...given, stored: [] });
  expect(lifetime).toMatchObject({ BenefitType: "Limitations", TimePeriod: "Lifetime", CovCatNum: 13 });
});

test("a waiting period in years shows in months, and is stored in months once it is typed", () => {
  const wait: Benefit = {
    ...plain,
    BenefitType: "WaitingPeriod",
    CoverageLevel: "None",
    CovCatNum: 9,
    Quantity: 1,
    QuantityQualifier: "Years",
  };
  expect(boxValue(crownWait, [wait], lists)).toBe(12);
  expect(setBox(crownWait, 6, [wait], given)[0]).toMatchObject({ Quantity: 6, QuantityQualifier: "Months" });
});

test("what has no box and no line stays a row, without those of a retired group", () => {
  const own: Benefit = { ...crowns, BenefitNum: 4, IsPatientOwn: true };
  const retired: Benefit = { ...exams, BenefitNum: 5, CodeGroupNum: 3 };
  expect(otherRows([...all, own, retired], lists)).toEqual([{ at: 3, benefit: own }]);
});

test("the simplified view says why it can't show a plan", () => {
  expect(notSimple(all, lists, [])).toBeUndefined();
  expect(notSimple([...all, { ...max, BenefitNum: 9 }], lists, [])).toBeUndefined();
  expect(notSimple([...all, { ...max, BenefitNum: 9, MonetaryAmt: 1000 }], lists, [])).toContain(
    "two different benefits",
  );
  const ortho = { ...max, CovCatNum: 13, TimePeriod: "Lifetime", YearlyMaximum: "Counts" } as const;
  expect(notSimple([ortho], lists, [])).toContain("orthodontics counts toward");
  expect(notSimple(all, { ...lists, CovCats: [] }, [])).toContain("categories");
});

test("frequencies have a line for what is entered and for what the practice asks for", () => {
  expect(frequencyRows(all, lists).map((one) => [one.group.GroupName, one.at])).toEqual([["Exam", 2]]);
  expect(frequencyRows([], lists).map((one) => [one.group.GroupName, one.at])).toEqual([["Exam", null]]);
  expect(ageRows([], lists).map((one) => one.group.GroupName)).toEqual(["Sealant"]);
  expect(frequencyOf(exams)).toBe("# Per Benefit Year");
  expect(withFrequency(exams, "Every # Months", 0)).toMatchObject({ QuantityQualifier: "Months", TimePeriod: "None" });
  expect(withFrequency(exams, "# Per Benefit Year", 4).TimePeriod).toBe("ServiceYear");
});

test("the yearly benefits follow the plan's year, and a line without a number is not stored", () => {
  expect(inYear(all, 7).map((one) => one.TimePeriod)).toEqual(["ServiceYear", "ServiceYear", "ServiceYear"]);
  expect(toStore([max, newFrequency(1)], 0)).toEqual([max]);
  expect(put(all, 1, null)).toEqual([max, exams]);
  expect(put(all, null, crowns)).toHaveLength(4);
});

test("a benefit that makes no sense is refused with the reason", () => {
  const fault = (more: Partial<Benefit>, hasPatient = true) => benefitFault({ ...crowns, ...more }, hasPatient);
  expect(fault({})).toBeUndefined();
  expect(fault({ CodeNum: 5 })).toContain("only enter one of");
  expect(fault({ IsPatientOwn: true }, false)).toContain("Pat box");
  expect(fault({ BenefitType: "Exclusions" })).toContain("unless type is CoInsurance");
  expect(fault({ MonetaryAmt: 5 })).toContain("only allowed for limitations");
  expect(fault({ Quantity: 2 })).toContain("quantity qualifier");
  expect(fault({ BenefitType: "WaitingPeriod", Percent: null })).toContain("months or years");
  expect(benefitFault({ ...exams, Quantity: 0 }, true)).toContain("quantity of zero");
  expect(fault({ TreatArea: "Quad" })).toContain("Treatment Area");
  expect(fault({ ToothRange: "1" })).toContain("Teeth can only");
});

test("only a limit in dollars on a part of the work can count toward the yearly maximum or not", () => {
  const limit = { ...max, CovCatNum: 9, YearlyMaximum: "Separate" } as const;
  expect(isLimitOfItsOwn(limit, lists)).toBe(true);
  expect(isLimitOfItsOwn(max, lists)).toBe(false);
  expect(finished(limit, lists)).toBe(limit);
  expect(finished({ ...crowns, YearlyMaximum: "Separate" }, lists).YearlyMaximum).toBe("Undecided");
});

test("a new limit counts toward the yearly maximum, one on orthodontics is not decided, and a patient's own begins as the plan's", () => {
  const codes = ["X0100", "X2700", "X6010", "X8000"].map((ProcCode, at) => ({ CodeNum: at + 1, ProcCode }));
  const all = {
    ...lists,
    CodeGroups: [
      { CodeGroupNum: 1, GroupName: "Implants", ProcCodes: "X2700, X6000-X6199" },
      { CodeGroupNum: 2, GroupName: "Braces", ProcCodes: "X8000-X8999" },
    ],
    CovSpans: [
      { CovCatNum: 1, FromCode: "X0000", ToCode: "X7999" },
      { CovCatNum: 9, FromCode: "X2700", ToCode: "X2799" },
      { CovCatNum: 13, FromCode: "X8000", ToCode: "X8999" },
    ],
    ProcedureCodes: codes,
  } as unknown as Parameters<typeof yearlyOfNew>[2];
  const of = (part: Partial<Benefit>, others: readonly Benefit[] = []) =>
    yearlyOfNew({ ...max, BenefitNum: null, ...part }, others, all);
  expect(of({ CovCatNum: 9 })).toBe("Counts");
  expect(of({ CovCatNum: 13 })).toBe("Undecided");
  expect([of({ CodeGroupNum: 1 }), of({ CodeGroupNum: 2 })]).toEqual(["Counts", "Undecided"]);
  expect([of({ CodeNum: 3 }), of({ CodeNum: 4 })]).toEqual(["Counts", "Undecided"]);
  // The yearly maximum itself has no such choice.
  expect(of({})).toBe("Undecided");
  const ofPlan = { ...max, CovCatNum: 9, YearlyMaximum: "Separate" } as const;
  expect(of({ CovCatNum: 9, IsPatientOwn: true }, [ofPlan])).toBe("Separate");
  expect(of({ CovCatNum: 9, IsPatientOwn: true, TimePeriod: "Lifetime" }, [ofPlan])).toBe("Counts");
});

test("teeth are typed in the practice's numbers and stored one by one", () => {
  expect(readTeeth("7-10, 2", "universal")).toEqual({ stored: "2,7,8,9,10", fault: null });
  expect(readTeeth("c-a", "universal").stored).toBe("A,B,C");
  expect(readTeeth("18-16", "fdi").stored).toBe("1,2,3");
  expect(readTeeth("99", "universal").fault).toBe("99 is not a valid tooth number.");
  expect(readTeeth("3-C", "universal").fault).toContain("same kind of tooth");
  expect(readTeeth("", "universal")).toEqual({ stored: "", fault: null });
});

test("a benefit is named after its group, its category, or its code", () => {
  const codes = [{ CodeNum: 5, ProcCode: "EX002", AbbrDesc: "Ex2" }] as never;
  expect(subjectOf(exams, lists, codes)).toBe("Exam");
  expect(subjectOf(crowns, lists, codes)).toBe("Crowns");
  expect(subjectOf({ ...crowns, CovCatNum: null, CodeNum: 5 }, lists, codes)).toBe("EX002-Ex2");
  expect(subjectOf(max, lists, codes)).toBe("");
});

test("the codes of a group: single ones and ranges, with their short names", () => {
  const codes = [
    { ProcCode: "X0120", AbbrDesc: "ExamA" },
    { ProcCode: "X0150", AbbrDesc: "" },
    { ProcCode: "X0151", AbbrDesc: "Other" },
  ];
  expect(codesOfGroup("X0120, X0140-X0150", codes)).toEqual(["X0120 - ExamA", "X0150"]);
  expect(codesOfGroup(undefined, codes)).toEqual([]);
});
