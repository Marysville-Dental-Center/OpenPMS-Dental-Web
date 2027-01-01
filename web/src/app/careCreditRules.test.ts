// SPDX-License-Identifier: AGPL-3.0-or-later
// Which field of the patient has the state for CareCredit, and where staff may not apply for a patient.
import { expect, test } from "vitest";
import { careCreditStatus, mayNotApply } from "./careCredit";

/** Two of the kind, and one of another. */
const PatFieldDefs = [
  { PatFieldDefNum: 4, FieldName: "Financing before", FieldType: "CareCreditStatus" },
  { PatFieldDefNum: 5, FieldName: "Financing", FieldType: "CareCreditStatus" },
  { PatFieldDefNum: 6, FieldName: "Likes", FieldType: "Text" },
];
const fields = [
  { FieldName: "Financing before", FieldValue: "Old" },
  { FieldName: "Financing", FieldValue: "Pre-Approved" },
  { FieldName: "Likes", FieldValue: "Mornings" },
];
const property = (ProgramNum: number, PropertyValue: string) => ({
  ProgramNum,
  PropertyDesc: "CareCreditPatField",
  PropertyValue,
});

test.each([
  ["5", "Pre-Approved"],
  ["4", "Old"],
  // It was made a field of another kind since.
  ["6", undefined],
  ["0", undefined],
  ["", undefined],
  [null, undefined],
])("the field that is chosen in the setup counts: %s says %s", (chosen, said) => {
  const ProgramProperties = [property(9, "4"), ...(chosen === null ? [] : [property(3, chosen)])];
  const Programs = [
    { ProgramNum: 9, ProgName: "PayConnect" },
    { ProgramNum: 3, ProgName: "CareCredit" },
  ];
  expect(careCreditStatus(fields, { Programs, ProgramProperties, PatFieldDefs } as never)).toBe(said);
});

test.each([
  // with clinics, the clinic's state, the practice's, and whether staff may not
  [true, "CA", "OR", true],
  [true, " california ", "OR", true],
  [true, "OR", "CA", false],
  [true, "", "CA", true],
  [false, "CA", "OR", false],
  [false, "OR", "CA", true],
  [true, "", "", false],
])("with clinics %s, the clinic in %j, the practice in %j: staff may not apply: %s", (isOn, State, practice, isNot) => {
  const Prefs = [
    { PrefName: "EasyNoClinics", ValueString: isOn ? "0" : "1" },
    { PrefName: "PracticeST", ValueString: practice },
  ];
  const Clinics = [{ ClinicNum: 7, State }];
  expect(mayNotApply(7, { Clinics, Prefs } as never)).toBe(isNot);
  // An appointment of no clinic goes by the practice.
  expect(mayNotApply(null, { Clinics, Prefs } as never)).toBe(practice === "CA");
});
