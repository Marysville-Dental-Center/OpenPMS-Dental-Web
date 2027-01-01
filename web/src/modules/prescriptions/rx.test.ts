// SPDX-License-Identifier: AGPL-3.0-or-later

import { expect, test } from "vitest";
import { layoutOf, type SheetField, undrawn } from "../../app/sheets/drawing";
import { laidOut } from "../../app/sheets/measure";
import { newsOf } from "./ErxPanel";
import {
  type Alert,
  alertWords,
  asksForProcedure,
  bodyOf,
  faultsOf,
  fieldsOf,
  filledBy,
  isStaff,
  linesOf,
  missingIn,
  ownWords,
  type Prescribers,
  parted,
  prescribers,
  procedureText,
  templatesFor,
  uncheckedWords,
  usualPrescriber,
} from "./rx";
import { inBatches, isTorn, layoutFor, placesIn } from "./sheet";

test("the list has the newest first, and the looks into the monitoring service apart", () => {
  const { prescriptions, looks } = parted([
    { RxNum: 1, RxDate: "2026-05-14" },
    { RxNum: 2, RxDate: "2026-11-12", RxType: "Rx" },
    { RxNum: 4, RxDate: "2026-06-01", RxType: "LogicoyAccess" },
    { RxNum: 3, RxDate: "2026-11-12" },
    { RxNum: 5, RxDate: null },
  ]);
  expect(prescriptions.map((one) => one.RxNum)).toEqual([3, 2, 1, 5]);
  expect(looks.map((one) => one.RxNum)).toEqual([4]);
});

test("what is missing before printing: only where the practice and the clinic want a procedure", () => {
  const Clinics = [
    { ClinicNum: 1, HasProcOnRx: true },
    { ClinicNum: 2, HasProcOnRx: false },
  ] as never;
  const on = { Prefs: [{ PrefName: "RxHasProc", ValueString: "1" }] as never, Clinics };
  expect([null, 1, 2].map((number) => asksForProcedure(on, number))).toEqual([true, true, false]);
  expect(asksForProcedure({ Prefs: [], Clinics }, 1)).toBe(false);
  expect(missingIn({ IsProcRequired: true }, true)).toEqual(["Procedure", "Days of Supply"]);
  expect(missingIn({ IsProcRequired: true, ProcNum: 7, DaysOfSupply: 3 }, true)).toEqual([]);
  expect(missingIn({ IsProcRequired: true }, false)).toEqual([]);
  expect(missingIn({ IsProcRequired: false }, true)).toEqual([]);
});

test("the fields: what somebody has to enter, and what goes to the API", () => {
  const mine = { ...fieldsOf({ RxDate: "2026-12-31", ProvNum: 1, DaysOfSupply: 7 }) };
  expect(faultsOf(mine, false)).toEqual({ Sig: null, RxDate: null, ProvNum: null, DaysOfSupply: null });
  expect(faultsOf({ ...mine, Sig: "x".repeat(256) }, false).Sig).toBe("At most 255 letters; these are 256.");
  expect(faultsOf({ ...mine, RxDate: null, ProvNum: null, DaysOfSupply: "a week" }, false)).toEqual({
    Sig: null,
    RxDate: "Please enter a date.",
    ProvNum: "Please select a provider.",
    DaysOfSupply: "Enter the days as a number, like 7.",
  });
  // One from a prescribing service may have come without a date.
  expect(faultsOf({ ...mine, RxDate: null }, true).RxDate).toBeNull();
  expect(bodyOf({ DaysOfSupply: " 7.5 ", Sig: "x" })).toEqual({ DaysOfSupply: 7.5, Sig: "x" });
  expect(bodyOf({ DaysOfSupply: "" })).toEqual({ DaysOfSupply: 0 });
  expect(bodyOf({ Sig: "x" })).toEqual({ Sig: "x" });
});

test("a template fills in all but its own notes, and the procedure only where that is asked for", () => {
  const template = { Drug: "Sample", Sig: "One", Notes: "Ask first", IsControlled: true, IsProcRequired: true };
  const filled = filledBy(template, true);
  expect(filled).toMatchObject({ Drug: "Sample", Sig: "One", Disp: "", IsControlled: true, IsProcRequired: true });
  expect(filled).not.toHaveProperty("Notes");
  expect(filledBy(template, false)).not.toHaveProperty("IsProcRequired");
});

test("templates are found by parts of words, in the drug or in how much of it", () => {
  const all = [
    { Drug: "Sample capsules 250 mg", Disp: "21" },
    { Drug: "Sample tablets", Disp: "6", IsControlled: true },
  ];
  const found = (typed: string, is = false) => templatesFor(all, typed, is).map((one) => one.Disp);
  expect(found("")).toEqual(["21", "6"]);
  expect(found("amp 250")).toEqual(["21"]);
  expect(found("TAB 6")).toEqual(["6"]);
  expect(found("", true)).toEqual(["6"]);
  expect(found("other")).toEqual([]);
});

test("a procedure in words", () => {
  const codes = [{ CodeNum: 3, ProcCode: "EX002", Descript: "Sample crown" }] as never;
  const one = { ProcNum: 1, CodeNum: 3, DateTP: "2026-04-01", ToothNum: "14", Surf: "", IsInProcess: false } as const;
  expect(procedureText({ ...one, ProcStatus: "C", DateComplete: "2026-05-14" }, codes, "universal")).toBe(
    "Completed 05/14/2026 · Sample crown, 14",
  );
  expect(procedureText({ ...one, ProcStatus: "TP", DateComplete: null }, codes, "fdi")).toBe(
    "Planned 04/01/2026 · Sample crown, 26",
  );
});

test("who can prescribe: persons of the clinic, oneself, and who stands in it", () => {
  const lists = {
    Providers: [
      { ProvNum: 1 },
      { ProvNum: 2 },
      { ProvNum: 3, IsHidden: true },
      { ProvNum: 4, IsNotPerson: true },
      { ProvNum: 5 },
    ],
    ProviderClinicLinks: [{ ProvNum: 2, ClinicNum: 8 }],
  } as unknown as Prescribers["lists"];
  const all = { lists, hasClinics: true, ClinicNum: 9, own: null, stored: null, withDea: null };
  const who = (more: Partial<Prescribers>) => prescribers({ ...all, ...more }).map((one) => one.ProvNum);
  expect(who({})).toEqual([1, 5]);
  expect(who({ ClinicNum: 8 })).toEqual([1, 2, 5]);
  expect(who({ hasClinics: false })).toEqual([1, 2, 5]);
  expect(who({ own: 2, stored: 3 })).toEqual([1, 2, 3, 5]);
  // Only those with a DEA number, but never without the one who is stored.
  expect(who({ withDea: new Set([5]), stored: 1 })).toEqual([1, 5]);
  const some = prescribers(all);
  expect(usualPrescriber(some, 5, 1)).toBe(5);
  expect(usualPrescriber(some, 2, 1)).toBe(1);
  expect(usualPrescriber(some, null, 3)).toBeNull();
  expect(usualPrescriber(some.slice(0, 1), null, null)).toBe(1);
});

test("who acts for somebody at the prescribing service", () => {
  const providers = [
    { ProvNum: 1, IsSecondary: false, NationalProvID: "" },
    { ProvNum: 2, IsSecondary: true, NationalProvID: "" },
    { ProvNum: 3, IsSecondary: true, NationalProvID: "made up" },
  ] as never;
  const staff = (EmployeeNum: number | null, ProvNum: number | null) => isStaff({ EmployeeNum, ProvNum }, providers);
  expect([staff(5, null), staff(5, 1), staff(5, 2), staff(5, 3), staff(null, 1)]).toEqual([
    true,
    false,
    true,
    false,
    false,
  ]);
});

test("the alerts in words: each thing once, and all of them", () => {
  const alert = (Kind: Alert["Kind"], Name: string, NotificationMsg = "", IsHighSignificance = false) => ({
    RxAlertNum: 1,
    DefNum: 1,
    RowNum: 1,
    Kind,
    Name,
    NotificationMsg,
    IsHighSignificance,
  });
  const all = [
    alert("Allergy", "made-up pills"),
    alert("Allergy", "made-up pills"),
    alert("Problem", "Example condition"),
    alert("Medication", "Examplin"),
    alert("Medication", "Samplicol", "", true),
    alert("Problem", "Other condition", "Made-up message."),
  ];
  expect(alertWords(all, false)).toEqual([
    "This patient has the following medical problems: Example condition.",
    "This patient has the following allergies: made-up pills.",
    "This patient is taking the following medications: Examplin, Samplicol.",
    "Made-up message.",
  ]);
  // The lesser ones can be left out only for medications.
  expect(alertWords(all, true)).toContain("This patient is taking the following medications: Samplicol.");
  expect(alertWords(all, true)).toContain("This patient has the following allergies: made-up pills.");
  expect(alertWords([], false)).toEqual([]);
  // What nobody gave a name, and what is gone from the list, is said all the same.
  const nameless = all
    .filter(({ Kind }) => Kind === "Allergy")
    .map((one) => ({ ...one, Name: "", NotificationMsg: "" }));
  expect(alertWords([...nameless, ...nameless.map((one) => ({ ...one, Name: null }))], false)).toEqual([
    "This patient has the following allergies: one without a name, one that is gone.",
  ]);
});

test("which layout: the clinic's, the practice's, or the one that everybody has", () => {
  const SheetDefs = [
    { SheetDefNum: 5, SheetType: "Rx", Description: "B" },
    { SheetDefNum: 6, SheetType: "Rx", Description: "A" },
    { SheetDefNum: 8, SheetType: "RxMulti", Description: "B" },
    { SheetDefNum: 7, SheetType: "RxMulti", Description: "A" },
  ];
  const lists = (value: string, clinic?: string) =>
    ({
      SheetDefs,
      Prefs: [{ PrefName: "SheetsDefaultRx", ValueString: value }],
      ClinicPrefs: clinic === undefined ? [] : [{ PrefName: "SheetsDefaultRx", ClinicNum: 2, ValueString: clinic }],
    }) as never;
  expect(layoutFor("Rx", lists("5"), null)).toEqual({ SheetDefNum: 5 });
  expect(layoutFor("Rx", lists("0"), null)).toEqual({ BuiltIn: "Rx" });
  expect(layoutFor("Rx", lists("99"), null)).toEqual({ BuiltIn: "Rx" });
  expect(layoutFor("Rx", lists("5", "6"), 2)).toEqual({ SheetDefNum: 6 });
  expect(layoutFor("Rx", lists("5", "0"), 2)).toEqual({ BuiltIn: "Rx" });
  expect(layoutFor("Rx", lists("5", "6"), 1)).toEqual({ SheetDefNum: 5 });
  expect(layoutFor("RxMulti", lists("5"), null)).toEqual({ SheetDefNum: 7 });
  expect(layoutFor("RxInstruction", lists("5"), null)).toEqual({ BuiltIn: "RxInstruction" });
  const names = ["Drug", "prov.nameFL", "pat.nameFL", "pat.Birthdate"];
  const fields = [...names, ...names.map((name) => `${name}2`), "Drug3"].map((FieldName) => ({ FieldName }));
  expect(placesIn(fields)).toBe(2);
  expect(inBatches([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]]);
});

test("several on a sheet: where texts that grow would reach over two papers, and an empty place is large and moves nothing", () => {
  const field = (FieldName: string, YPos: number, FieldValue: string, more: SheetField = {}): SheetField => ({
    FieldType: "OutputText",
    FieldName,
    FieldValue,
    FontName: "Arial",
    FontSize: 8,
    XPos: 90,
    YPos,
    Width: 150,
    Height: 14,
    ...more,
  });
  const sheetOf = (Sig: string) => ({
    Sheet: { SheetType: "RxMulti", Width: 850, Height: 1100, IsLandscape: true } as const,
    Fields: [
      field("Drug3", 629, "Made-up rinse"),
      field("Sig3", 677, Sig, { GrowthBehavior: "DownLocal" }),
      field("prov.nameFL3", 830, "Signature"),
      // As the API fills a place for which there is no prescription.
      field("Drug4", 629, "VOID", { XPos: 639, Width: 300, FontSize: 50, GrowthBehavior: "FillDown" }),
      field("Disp4", 650, "", { XPos: 639 }),
    ],
  });
  const short = laidOut(layoutOf(sheetOf("Rinse")));
  expect([short.refused, short.cut]).toEqual([[], []]);
  const drug = short.pages[0]?.fields.find(({ key }) => key.FieldName === "Drug4");
  expect([drug?.content.kind === "text" && drug.content.font.size, drug?.foot]).toEqual([50, null]);
  expect(isTorn(sheetOf("Rinse"))).toBe(false);
  expect(isTorn(sheetOf("Rinse with it in the morning and in the evening, and spit it out. ".repeat(12)))).toBe(true);
});

test("a layout with something that can't be drawn here isn't printed in half", () => {
  const kinds = (...all: [NonNullable<SheetField["FieldType"]>, string?][]) =>
    undrawn(all.map(([FieldType, FieldValue = ""]) => ({ FieldType, FieldValue })));
  expect(kinds(["OutputText"], ["Line"], ["Image"], ["Parameter"], ["PatImage"])).toEqual([]);
  expect(kinds(["SigBoxPractice"], ["SigBox"], ["PatImage", "7"])).toEqual(["signature box", "picture of the patient"]);
});

test("the news from the prescribing service", () => {
  const nothing = { Changed: false, New: [], DeletedRxNums: [], StoppedMedicationPatNums: [] };
  const answer = { IsChanged: false, CountsStatus: "Asked", Counts: null, PatientStatus: "Asked" } as const;
  expect(newsOf({ ...answer, Prescriptions: nothing })).toEqual({
    kind: "done",
    text: "Nothing new came into the Chart.",
  });
  const Counts = { RefillRequests: 1, TransactionErrors: 0, PendingPrescriptions: 2, AsOf: "" };
  const New = [{ ExternalId: "1", RxNum: 1, MedicationPatNum: 1 }];
  expect(newsOf({ ...answer, Counts, Prescriptions: { ...nothing, New } }).text).toBe(
    "1 prescription came into the Chart. Waiting there: 2 pending prescriptions, 1 refill request.",
  );
  expect(newsOf({ ...answer, PatientStatus: "Unreachable", Prescriptions: null })).toEqual({
    kind: "danger",
    text: "The prescribing service didn't answer. What was prescribed there isn't in the Chart yet.",
  });
  expect(newsOf({ ...answer, PatientStatus: "NotDue", Prescriptions: null }).kind).toBe("done");
});

test("the field for the directions is as high as they need", () => {
  expect(linesOf("", 2)).toBe(2);
  expect(
    linesOf("1 tablet by mouth every 6 hours as needed for made-up pain, with food, not more than 4 a day", 2),
  ).toBe(3);
  expect(linesOf("One\nTwo\nThree\nFour", 2)).toBe(4);
});

test("what the patient has as Other is named in their own words, and it is said that no alert knows it", () => {
  const allergy = (AllergyNum: number, Description: string, Reaction: string, StatusIsActive = true) => ({
    Allergy: { AllergyNum, Reaction, StatusIsActive },
    AllergyDef: { Description },
  });
  const own = ownWords({
    Allergies: [
      allergy(1, "Other", " Penicilin, the pink one "),
      allergy(2, "other", ""),
      allergy(3, "Made-up latex", "Rash"),
      allergy(4, "Other", "Long ago", false),
    ],
    Problems: [{ Disease: { DiseaseNum: 9, PatNote: "Made-up trouble" }, DiseaseDef: { DiseaseName: "Other" } }],
  });
  expect(uncheckedWords(own)).toBe(
    "No alert can tell whether this drug is safe with what the patient has as “Other” allergy: “Penicilin, the pink one”, “without saying what”. Compare it yourself.",
  );
  const alert = (Kind: Alert["Kind"], RowNum: number) => ({
    ...{ RxAlertNum: 1, DefNum: 1, RowNum, Kind, Name: "Other", NotificationMsg: "", IsHighSignificance: false },
  });
  expect(alertWords([alert("Allergy", 1), alert("Problem", 9)], false, own)).toEqual([
    "This patient has the following medical problems: Other (Made-up trouble).",
    "This patient has the following allergies: Other (Penicilin, the pink one).",
  ]);
  expect(uncheckedWords(ownWords({ Allergies: [allergy(3, "Made-up latex", "Rash")], Problems: [] }))).toBeNull();
  expect(uncheckedWords(null)).toBeNull();
});
