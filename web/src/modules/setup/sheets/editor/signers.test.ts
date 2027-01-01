// SPDX-License-Identifier: AGPL-3.0-or-later
// Who signs in a box, and what can stand on a dashboard.
import { expect, test } from "vitest";
import { newSpecials, newTables } from "./byProgram";
import { hasRefusedWord, offeredOnDashboard } from "./dashboard";
import type { Draft, FieldDef } from "./draft";
import { mayAdd, newField, type SheetKind } from "./offered";
import { isSizable } from "./places";
import { fieldFaults } from "./rules";
import { allForPatient, nameFor, signerOf } from "./signers";

const draftOf = (fields: readonly FieldDef[], SheetType: Draft["def"]["SheetType"] = "Consent"): Draft => ({
  def: { SheetType: SheetType ?? "Consent", Width: 400, Height: 600, PageCount: 1 },
  items: fields.map((field, at) => ({ key: String.fromCharCode(97 + at), field })),
});
const box = (ReportableName = "", more: Partial<FieldDef> = {}): FieldDef => ({
  FieldType: "SigBox",
  ReportableName,
  ...more,
});

test("who signs is the end of the name for reports, and what stood before it stays", () => {
  expect(signerOf(box())).toBe("patient");
  expect(signerOf(box("consent01_dentist_signature"))).toBe("dentist");
  expect(signerOf(box("dentist_signature_of_old"))).toBe("patient");
  expect(nameFor(box("consent01"), "witness")).toBe("consent01_witness_signature");
  expect(nameFor(box("consent01_witness_signature"), "staff")).toBe("consent01_staff_signature");
  expect(nameFor(box("consent01_staff_signature"), "patient")).toBe("consent01");
  const own = nameFor(box(), "dentist");
  expect(signerOf(box(own))).toBe("dentist");
  expect(nameFor(box(own), "patient")).toBe("");
});

test("several boxes of which none is the practice's are told, in each language by itself", () => {
  const spanish = { Language: "spa" };
  expect(allForPatient(draftOf([box(), box()]))).toEqual(["a"]);
  expect(allForPatient(draftOf([box()]))).toEqual([]);
  expect(allForPatient(draftOf([box(), box("x_dentist_signature")]))).toEqual([]);
  expect(allForPatient(draftOf([box(), { FieldType: "SigBoxPractice" }]))).toEqual([]);
  expect(allForPatient(draftOf([box(), box("x_staff_signature"), box("", spanish), box("", spanish)]))).toEqual(["c"]);
});

test("a dashboard has its own fields, in their size, and nothing on it grows", () => {
  const offered = offeredOnDashboard({
    kind: { Words: ["nameFL", "patientPortalCredentials"] } as unknown as SheetKind,
    why: undefined,
  });
  const kind = offered.kind as SheetKind;
  expect(
    ["StaticText", "PatImage", "Grid", "Special", "Line", "Rectangle"].every((one) => mayAdd(offered, one as "Line")),
  ).toBe(true);
  expect(
    ["Image", "InputField", "OutputText", "SigBox", "CheckBox"].some((one) => mayAdd(offered, one as "Line")),
  ).toBe(false);
  expect(kind.Words).toEqual(["nameFL"]);
  expect(newSpecials(kind).map(({ text }) => text)).toEqual([
    "Insurance of the family",
    "Insurance of the patient",
    "Tooth chart",
    "Legend of the tooth chart",
  ]);
  const [visits] = newTables(kind);
  const made = newField(draftOf([]).def, "Grid", visits?.FieldName, visits?.more);
  expect(made).toMatchObject({ FieldName: "ApptsGrid", GrowthBehavior: "None" });
  expect(isSizable(made)).toBe(true);
  // Wider than this dashboard as the program has it.
  const legend = newSpecials(kind).at(-1);
  const narrow = newField(draftOf([], "PatientDashboardWidget").def, "Special", legend?.FieldName, legend?.more);
  expect(narrow).toMatchObject({ FieldName: "toothChartLegend", Width: 400, Height: 14 });
  expect(newField(draftOf([]).def, "Special", legend?.FieldName, legend?.more)).toMatchObject({ Width: 640 });
});

test("words that would make a password have no place on a dashboard", () => {
  const field: FieldDef = {
    FieldType: "StaticText",
    FieldValue: "See [PatientPortalCredentials]",
    XPos: 1,
    YPos: 1,
    Width: 50,
    Height: 20,
  };
  expect(hasRefusedWord(field)).toBe(true);
  expect(fieldFaults(draftOf([field], "PatientDashboardWidget"), null)[0]?.text).toMatch(/can't stand on a dashboard/);
  expect(fieldFaults(draftOf([field], "PatientLetter"), null)).toEqual([]);
});
