// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import type { Schemas } from "../../../api/types";
import { conflictsOf, hasInsurance, isSamePerson, movingWith, type Person } from "./compare";
import { carriersDiffer, problemsDone } from "./lists";
import { mismatchesOf, type Names } from "./mismatches";
import { planSearches } from "./plans";
import { findRows } from "./RowField";

type Chart = Schemas["FamilyModule"];
const chart = (more: object) =>
  ({
    PatNum: 1,
    Family: { Guarantor: 1, SuperFamily: null, Members: [] },
    MemberFacts: [],
    ...more,
  }) as unknown as Chart;
const field = (FieldName: string, FieldValue: string) => ({ FieldName, FieldValue });

test("the same person: names without capitals and spaces, and the birth date", () => {
  const one = { FName: "Ines ", LName: "DEMO", Birthdate: "1979-03-14" } as Person;
  const other = { FName: "ines", LName: "Demo", Birthdate: "1979-03-14" } as Person;
  expect(isSamePerson(one, other)).toBe(true);
  expect(isSamePerson(one, { ...other, Birthdate: null })).toBe(false);
});

test("patient fields: only those that both have with different values, in the order of the one that goes", () => {
  const from = chart({
    PatFields: [field("School", "A"), field("Day", "Friday"), field("Found", "x"), field("Day", "Monday")],
  });
  const into = chart({ PatFields: [field("Day", "Thursday"), field("Found", "x")] });
  expect(conflictsOf(from, into)).toEqual([{ name: "Day", from: "Friday", into: "Thursday" }]);
});

test("insurance that hangs on a missing plan counts, that of the family doesn't; a guarantor's living members move", () => {
  expect(hasInsurance(chart({ Insurance: [{ PatNum: 2, Items: [{}] }] }))).toBe(false);
  expect(hasInsurance(chart({ Insurance: [], HasInvalidPatPlans: true }))).toBe(true);
  const Members = [{ PatNum: 1 }, { PatNum: 2, PatStatus: "Patient" }, { PatNum: 3, PatStatus: "Deleted" }];
  expect(movingWith(chart({ Family: { Guarantor: 1, Members } })).map(({ PatNum }) => PatNum)).toEqual([2]);
  expect(movingWith(chart({ Family: { Guarantor: 9, Members } }))).toEqual([]);
});

test("carriers: what only the one that stays has is no difference", () => {
  const carrier = (more: object) =>
    ({ CarrierName: "Sample", Phone: "1", ElectID: "9", IsHidden: false, ...more }) as Parameters<
      typeof carriersDiffer
    >[0];
  expect(carriersDiffer(carrier({ Phone: "" }), carrier({}))).toEqual([]);
  expect(carriersDiffer(carrier({ City: "A", Zip: "1", IsHidden: true }), carrier({}))).toEqual([
    "Carrier Address",
    "Is Hidden",
  ]);
});

const names: Names = {
  carriers: [],
  employers: [],
  feeScheds: [[11, "Standard"]],
  claimForms: [],
  filingCodes: [],
  filingSubtypes: [],
  billingTypes: [],
};

test("insurance plans: each field in the words of its window, and benefits in any order", () => {
  const benefit = (BenefitNum: number, Percent: number, more = {}) => ({
    BenefitNum,
    Percent,
    MonetaryAmt: -1,
    ...more,
  });
  const plan = { PlanType: "", FeeSched: 11, IsMedical: false, MonthRenew: 0, GroupNum: "1" };
  const benefits = [benefit(1, 80), benefit(2, 50)];
  const turned = [benefit(3, 50), benefit(4, 80), benefit(5, 10, { PatPlanNum: 6 })];
  expect(mismatchesOf({ plan, benefits }, { plan: { ...plan, PlanNote: "" }, benefits: turned }, names)).toEqual([]);
  const other = { ...plan, PlanType: "p", FeeSched: null, IsMedical: true, MonthRenew: 7, GroupNum: "" };
  expect(mismatchesOf({ plan, benefits }, { plan: other, benefits: [benefit(1, 80)] }, names)).toEqual([
    { label: "Group Num", from: "1", into: "(blank)" },
    { label: "Medical Insurance", from: "No", into: "Yes" },
    { label: "Plan Type", from: "Category Percentage", into: "PPO Percentage" },
    { label: "Fee Schedule", from: "Standard", into: "none" },
    { label: "Benefit Year Renew Month", from: "Calendar Year", into: "July" },
    { label: "Benefits", from: "2 benefits, not the same", into: "1 benefit" },
  ]);
});

test("a plan is searched by its number, a group's number, or the carrier and the employer", () => {
  expect(planSearches("#801")).toMatchObject([{ PlanNumHas: "801" }]);
  expect(planSearches("47")).toMatchObject([{ GroupNum: "47" }]);
  expect(planSearches(" sample ")).toMatchObject([{ CarrierName: "sample" }, { EmpName: "sample" }]);
  expect(planSearches("s")).toEqual([]);
});

test("rows are found by any word or the number, hidden ones last", () => {
  const rows = [
    { num: 12, text: "Sample Insurance", isHidden: true },
    { num: 7, text: "Sample Ins.", about: "Sampletown" },
    { num: 3, text: "Other", about: "#3" },
  ];
  expect(findRows(rows, "sam").map(({ num }) => num)).toEqual([7, 12]);
  expect(findRows(rows, "12").map(({ num }) => num)).toEqual([12]);
});

test("after problems were merged: what somebody has to look at", () => {
  const both = { DiseaseNameDiscarded: "A", DiseaseNameKept: "B", CountProblemsMoved: 4 };
  expect(problemsDone(both)).toEqual({
    text: 'Problem "A" was merged into "B". Patient problems moved: 4.',
    warning: undefined,
  });
  expect(problemsDone({ ...both, CountPatientsWithBoth: 2, CountEFormFieldDefsNamingDiscarded: 1 }).warning).toBe(
    "2 patients had both problems and now have this one twice. 1 field of sheets and eForms still has the old name and must be edited.",
  );
});
