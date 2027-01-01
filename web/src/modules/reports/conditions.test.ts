// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import {
  type Condition,
  type ConditionField,
  comparesFor,
  compareText,
  conditionWords,
  type Draft,
  draftOf,
  isOffered,
  newDraft,
  readDraft,
} from "./conditions";
import { type NameLists, namesOf } from "./names";

const field = (Field: string, Kind: ConditionField["Kind"], more: Partial<ConditionField> = {}): ConditionField => ({
  Field,
  Kind,
  Values: null,
  Category: null,
  TakesDates: false,
  ValueKinds: null,
  Description: null,
  ...more,
});
const names = namesOf({
  Providers: [],
  Clinics: [],
  Defs: [{ DefNum: 7, Category: "BillingTypes", ItemName: "Standard", ItemValue: "", ItemOrder: 0, IsHidden: false }],
  Userods: [],
  FeeScheds: [],
  Prefs: [],
  PayPeriods: [],
} as unknown as NameLists);
const today = "2027-01-12";
const read = (one: ConditionField, more: Partial<Draft>) =>
  readDraft({ ...newDraft("PatientsRaw", one, 1), ...more }, one, today);
const lab = field("LabResult", "Text", { TakesDates: true, ValueKinds: ["CE", "DT", "NM", "SN", "TM", "TS"] });

test("each kind of field is compared as the API takes it", () => {
  expect(comparesFor(field("City", "Text"))[0]).toBe("Contains");
  expect(comparesFor(field("Birthday", "Text"))).not.toContain("Contains");
  expect(comparesFor(field("Age", "Number"))).toEqual(["Equals", "NotEquals", "After", "From", "Before", "To"]);
  expect(comparesFor(field("PatStatus", "Choice"))).toEqual(["Equals", "NotEquals"]);
  expect(comparesFor(field("Problem", "Text"))).toEqual(["Equals"]);
  expect(comparesFor(field("Medication", "Text"))).toEqual(["Contains"]);
  expect(comparesFor(lab, "SN")).toEqual(["Equals"]);
  expect(comparesFor(lab, "NM")).toContain("After");
  expect(compareText(field("LastVisit", "Date"), "From")).toBe("is on or after");
  expect(compareText(field("Age", "Number"), "From")).toBe("is at least");
});

test("what is typed becomes a condition, or says what is wrong", () => {
  expect(read(field("City", "Text"), { text: " Sample " })).toEqual({
    condition: { Field: "City", Compare: "Contains", Values: ["Sample"] },
  });
  expect(read(field("City", "Text"), { text: " " })).toEqual({ fault: "Enter a value." });
  expect(read(field("Age", "Number"), { text: "old" })).toEqual({ fault: "Enter a number." });
  expect(read(field("LastVisit", "Date"), { text: "12/31/2026", compare: "Before" })).toEqual({
    condition: { Field: "LastVisit", Compare: "Before", Values: ["2026-12-31"] },
  });
  expect(read(field("Birthday", "Text"), { text: "3/4" })).toMatchObject({ condition: { Values: ["03-04"] } });
  expect(read(field("Birthday", "Text"), { text: "2/30" })).toHaveProperty("fault");
  expect(read(field("BirthMonth", "Number"), { text: "13" })).toHaveProperty("fault");
  expect(read(field("SSN", "Text"), { text: "000-12-3456" })).toMatchObject({ condition: { Values: ["000123456"] } });
  expect(read(field("IsHidden", "YesNo"), { chosen: [] })).toEqual({ fault: "Choose at least one." });
  expect(read(field("IsHidden", "YesNo"), { chosen: [false] })).toMatchObject({ condition: { Values: [false] } });
});

test("a lab result has its code, its kind and its value", () => {
  const typed = { text: "1004-1", compare: "After", value: "200", from: "2026-01-01" } as const;
  expect(read(lab, typed)).toEqual({
    condition: {
      Field: "LabResult",
      Compare: "After",
      Values: ["1004-1"],
      DateFrom: "2026-01-01",
      ValueKind: "NM",
      Value: 200,
    },
  });
  expect(read(lab, { ...typed, value: "" })).toEqual({ fault: "Enter the lab value." });
  expect(read(lab, { ...typed, compare: "Equals", valueKind: "SN" })).toMatchObject({ condition: { ValueKind: "SN" } });
  expect(read(lab, { ...typed, compare: "Equals", valueKind: "SN" })).not.toHaveProperty("condition.Value");
  expect(read(lab, { ...typed, valueKind: "TM", value: "25:00" })).toHaveProperty("fault");
  expect(read(lab, { ...typed, to: "2025-01-01" })).toEqual({ fault: "The dates are the wrong way round." });
});

test("a condition can be changed again", () => {
  const visit = field("LastVisit", "Date");
  const condition: Condition = { Field: "LastVisit", Compare: "From", Values: ["2026-12-31"] };
  const draft = draftOf(condition, visit, 3);
  expect(draft.text).toBe("12/31/2026");
  expect(readDraft(draft, visit, today)).toEqual({ condition });
});

test("the words above the list", () => {
  const status = field("PatStatus", "Choice", { Values: ["Patient", "Inactive", "Archived"] });
  const words = (one: ConditionField, condition: Omit<Condition, "Field">) =>
    conditionWords({ Field: one.Field, ...condition }, one, names);
  expect(words(status, { Compare: "NotEquals", Values: ["Inactive", "Archived"] })).toBe(
    "Status is not Inactive nor Archived",
  );
  expect(
    words(field("BillingType", "Definition", { Category: "BillingTypes" }), { Compare: "Equals", Values: [7] }),
  ).toBe("Billing Type is Standard");
  expect(words(lab, { Compare: "After", Values: ["1004-1"], ValueKind: "NM", Value: 200 })).toBe(
    "Lab Result 1004-1 is more than 200",
  );
});

test("in the Patient List all genders are ticked, since it is a column there", () => {
  const gender = field("Gender", "Choice", { Values: ["Male", "Female"] });
  expect(newDraft("EhrPatientList", gender, 1).chosen).toEqual(["Male", "Female"]);
  expect(newDraft("PatientsRaw", gender, 1).chosen).toEqual([]);
});

test("what somebody may not see is no column and no condition", () => {
  const may =
    (...all: string[]) =>
    (one: string) =>
      all.includes(one);
  expect(isOffered("PatientsRaw", "City", may())).toBe(true);
  expect(isOffered("PatientsRaw", "Birthday", may())).toBe(false);
  expect(isOffered("PatientsRaw", "SSN", may("PatientSSNView"))).toBe(true);
  expect(isOffered("ReferralsRaw", "SSN", may("PatientSSNView"))).toBe(false);
});
