// SPDX-License-Identifier: AGPL-3.0-or-later
// The words of the lists, and what has to be right before something is saved.
import { expect, test } from "vitest";
import {
  infoFields,
  medicationFields,
  numberIn,
  relativeFaults,
  vitalsBody,
  vitalsFaults,
  vitalsFields,
} from "./fields";
import { changesOf, merged } from "./form";
import {
  allergyName,
  bmiOf,
  interventionCodes,
  isOther,
  isShownProblem,
  isTaken,
  medicationName,
  namesOf,
  reactionOf,
  smokingStatus,
  sourceOf,
  statusCodes,
  tobaccoRows,
  vitalsRow,
  weightWords,
} from "./history";
import { likely } from "./Panels";
import { invented } from "./testServer";

const names = namesOf({
  Prefs: [],
  Providers: [],
  DiseaseDefs: [],
  Medications: [
    { MedicationNum: 1, MedName: "Samplium", GenericNum: 1 },
    { MedicationNum: 2, MedName: "Sample tablets", GenericNum: 1 },
    { MedicationNum: 3, MedName: "Sample drops", GenericNum: 99 },
  ] as never,
});

test("a brand shows its generic; what isn't in the list keeps its own words", () => {
  expect(medicationName({ MedicationNum: 2 }, names)).toBe("Sample tablets (Samplium)");
  expect(medicationName({ MedicationNum: 1 }, names)).toBe("Samplium");
  expect(medicationName({ MedicationNum: 3 }, names)).toBe("Sample drops");
  expect(medicationName({ MedicationNum: null, MedDescript: "From eRx" }, names)).toBe("From eRx");
  expect(medicationName({ MedicationNum: 44 }, names)).toBe("MISSING MEDICATION");
});

test("a medication that ends today is still taken today", () => {
  const today = "2026-12-31";
  expect(isTaken({ DateStop: null }, today)).toBe(true);
  expect(isTaken({ DateStop: "2026-12-31" }, today)).toBe(true);
  expect(isTaken({ DateStop: "2026-12-30" }, today)).toBe(false);
});

test("where an order came from", () => {
  expect(sourceOf({ ErxGuid: "" })).toBe("");
  expect(sourceOf({ ErxGuid: "12345" })).toBe("DoseSpot");
  expect(sourceOf({ ErxGuid: "DS_PatientReported7" })).toBe("DoseSpot");
  expect(sourceOf({ ErxGuid: "OD_SelfReported7" })).toBe("");
  expect(sourceOf({ ErxGuid: "0f8fad5b-d9cb-469f-a165-70867728950e" })).toBe("NewCrop");
});

test("allergies and problems", () => {
  const [pills, other, missing] = invented().Allergies;
  expect(pills && [allergyName(pills), reactionOf(pills)]).toEqual(["Made-up pills", "Rash, 04/02/2018"]);
  expect(missing && [allergyName(missing), reactionOf(missing)]).toEqual(["MISSING ALLERGY", ""]);
  expect([isOther(other?.Description), isOther(" oTHER "), isOther("Others"), isOther(null)]).toEqual([
    true,
    true,
    false,
    false,
  ]);
  expect(invented().Problems.map(isShownProblem)).toEqual([true, true, false]);
});

test("vital signs: nothing where nothing was taken", () => {
  expect(
    vitalsRow({ DateTaken: "2026-11-12", BpSystolic: 128, BpDiastolic: 82, Pulse: 70, Height: 66, Weight: 150 }),
  ).toEqual({
    date: "11/12/2026",
    pressure: "128/82",
    pulse: "70",
    height: "66",
    weight: "150",
    bmi: "24.2",
  });
  const empty = { date: "", pressure: "", pulse: "", height: "", weight: "", bmi: "" };
  expect(vitalsRow({ BpSystolic: 0, BpDiastolic: 0, Pulse: 0, Height: 0, Weight: 0 })).toEqual(empty);
  expect(bmiOf(0, 150)).toBe("");
  expect(weightWords({ WeightCode: "238131007", BMIPercentile: -1 })).toBe("Overweight");
  expect(weightWords({ WeightCode: "", BMIPercentile: 55 })).toBe("BMI Percentile 55");
});

test("what is typed for vital signs", () => {
  expect([numberIn("", true), numberIn(" 70 ", true), numberIn("70.5", true), numberIn("70.5", false)]).toEqual([
    0,
    70,
    null,
    70.5,
  ]);
  expect([numberIn("-3", false), numberIn("abc", false)]).toEqual([null, null]);
  const typed = { ...vitalsFields({ DateTaken: "1979-03-13" }), Height: "x", BpSystolic: "1.5" };
  const faults = vitalsFaults(typed, "1979-03-14");
  expect(faults.DateTaken).toContain("Exam date cannot be before the patient's birthdate");
  expect([faults.Height, faults.BpSystolic, faults.Weight]).toEqual([
    "Please fix height first.",
    "Please fix BP first.",
    null,
  ]);
  expect(vitalsFaults({ ...typed, DateTaken: null }, null).DateTaken).toBe("Please enter a date.");
  const [before] = invented().Vitalsigns;
  expect(vitalsBody(vitalsFields(before), 912)).toMatchObject({ PatNum: 912, Height: 66, IsPregnant: true });
});

test("only what changed goes to the API; of two who changed something, neither is lost", () => {
  const before = medicationFields({ PatNote: "One", DateStart: "2026-01-01" });
  expect(changesOf(before, { ...before })).toBeNull();
  const mine = { ...before, PatNote: "Two" };
  expect(changesOf(before, mine)).toEqual({ PatNote: "Two" });
  expect(merged(before, mine, { ...before, DateStop: "2026-12-31" })).toEqual({
    mine: { ...mine, DateStop: "2026-12-31" },
    clashes: [],
  });
  expect(merged(before, mine, { ...before, PatNote: "Three" })).toEqual({ mine, clashes: ["PatNote"] });
  expect(merged(before, mine, mine).clashes).toEqual([]);
});

test("the notes from the old window have one kind of line end", () => {
  const history = invented();
  history.PatientNote.Medical = "One\r\nTwo";
  expect(infoFields(history).Medical).toBe("One\nTwo");
});

test("family health needs a name and a problem", () => {
  expect(relativeFaults({ Relationship: "Parent", PersonName: " ", DiseaseDefNum: null })).toEqual({
    PersonName: "Name required.",
    DiseaseDefNum: "Problem required.",
  });
});

test("the one in the list that has every word of what a patient typed", () => {
  const list = ["Made-up nuts", "Made-up latex", "Old nuts"].map((text, at) => ({
    value: at + 1,
    text,
    isHidden: at === 2,
  }));
  expect(likely("NUTS made-up", list)).toBe(1);
  expect(likely("made-up", list)).toBeNull();
  expect(likely(" ", list)).toBeNull();
});

test("tobacco use: the status, the events with the latest first, and the codes of each filter", () => {
  const history = invented();
  const tobacco = history.Tobacco;
  if (!tobacco) throw new Error("It has one.");
  expect(smokingStatus(history)).toBe("Never smoked");
  const withCode = (SmokingSnoMed: string) => ({ ...history, Patient: { ...history.Patient, SmokingSnoMed } });
  expect(smokingStatus(withCode(""))).toBe("None");
  // What an old save wrote where nothing was chosen, and a code that no list has.
  expect(smokingStatus(withCode("2"))).toBe("None");
  expect(smokingStatus(withCode("160603005"))).toBe("160603005 (unknown code)");
  tobacco.Interventions = [
    {
      InterventionNum: 1,
      DateEntry: "2026-06-01",
      CodeValue: "900006",
      CodeSystem: "RXNORM",
      CodeDescription: "Patches",
      IsPatDeclined: true,
    },
  ];
  tobacco.CessationMedications = [{ MedicationPatNum: 11, CodeDescription: "Patches" }];
  const rows = tobaccoRows(history, (moment) => moment.slice(0, 10));
  expect(rows.map(({ is, date, text }) => [is, date, text])).toEqual([
    ["intervention", "06/01/2026", "Patches, declined"],
    ["assessment", "05/14/2026", "Never smoked"],
    ["medication", "03/01/2021", "Patches"],
  ]);
  const codes = (filter: Parameters<typeof statusCodes>[1]) =>
    statusCodes(tobacco, filter, []).map((one) => one.Description);
  expect([codes("All"), codes("User"), codes("Frequent")]).toEqual([
    ["Never smoked", "Smokes every day"],
    ["Smokes every day"],
    [],
  ]);
  tobacco.Assessments = tobacco.Assessments.map((one) => ({
    ...one,
    CodeValueResult: "9",
    ResultDescription: "Something else",
  }));
  expect(codes("User")).toEqual(["Smokes every day", "Something else"]);
  expect(interventionCodes(tobacco, "Med").map((one) => one.CodeSystem)).toEqual(["RXNORM"]);
});
