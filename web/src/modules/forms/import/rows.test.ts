// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { birthdateOf, isMaskedDate, isMaskedNumber, phoneText, type SheetField } from "./reading-form";
import {
  type Around,
  bodyOf,
  type Chart,
  changedSince,
  type Edits,
  hasNewInsurance,
  type Row,
  rowsOf,
  stopsOf,
} from "./rows";

const today = "2027-01-12";
const input = (FieldName: string, FieldValue: string): SheetField => ({
  FieldType: "InputField",
  FieldName,
  FieldValue,
});
const printed = (FieldName: string, FieldValue: string): SheetField => ({
  FieldType: "OutputText",
  FieldName,
  FieldValue,
});
const box = (FieldName: string, RadioButtonValue: string, isOn = true): SheetField => ({
  FieldType: "CheckBox",
  FieldName,
  RadioButtonValue,
  FieldValue: isOn ? "X" : "",
});

const member = (PatNum: number, FName: string) => ({
  PatNum,
  FName,
  LName: "Demo",
  MiddleI: "",
  Preferred: "",
  PatStatus: "Patient" as const,
});
const chart = (more: Partial<Chart> = {}, patient: Partial<Chart["Patient"]> = {}): Chart =>
  ({
    PatNum: 912,
    Patient: {
      PatStatus: "Patient",
      LName: "Demo",
      FName: "Ines",
      MiddleI: "",
      Preferred: "",
      Gender: "Female",
      Position: "Married",
      Birthdate: "1979-03-14",
      SSN: "",
      WkPhone: "",
      WirelessPhone: "(503)555-0142",
      Email: "ines@example.com",
      PreferContactMethod: "None",
      PreferConfirmMethod: "None",
      PreferRecallMethod: "None",
      StudentStatus: "",
      Address: "12 Example Street",
      Address2: "",
      City: "Sampletown",
      State: "OR",
      Zip: "97000",
      HmPhone: "(503)555-0140",
      ...patient,
    },
    Note: { ICEName: "", ICEPhone: "" },
    IsAddressSameForFamily: true,
    Members: [member(912, "Ines"), member(911, "Jay")],
    OtherPatients: [],
    Coverages: [],
    InsPendings: [],
    InsuranceCards: [],
    Allergies: [],
    Problems: [],
    Medications: [],
    ReferredFrom: null,
    PatFields: [],
    Vitalsign: null,
    Covers: { PatNums: [912] },
    ...more,
  }) as unknown as Chart;
const lists: Around["lists"] = {
  Referrals: [{ ReferralNum: 191, LName: "Model", FName: "Carla", MName: "", IsHidden: false }],
  Medications: [
    { MedicationNum: 51, MedName: "Samplium", GenericNum: 51, IsHidden: false },
    { MedicationNum: 52, MedName: "Sample tablets", GenericNum: 51, IsHidden: false },
  ],
  allergies: [],
  DiseaseDefs: [],
};
const around = (
  fields: readonly SheetField[],
  { SheetType = "PatientForm" as const, ...more }: { SheetType?: "PatientForm" | "MedicalHistory" } = {},
  on: Chart = chart(),
): Around => ({
  ...{ sheet: { SheetType, IsWebForm: false }, fields, chart: on, lists, region: "en-US", today },
  known: { allergies: ["Dust", "Nuts", "Other"], problems: ["Example condition", "Sample trouble", "Other"] },
  ...more,
});
const history = (fields: readonly SheetField[], more: Partial<Chart>) =>
  around(fields, { SheetType: "MedicalHistory" }, chart(more));
const rowIn = (rows: readonly Row[], key: string) => rows.find((row) => row.key === key) as Row;
const short = (rows: readonly Row[]) =>
  rows.map(({ name, nowText, given, valueText, isTicked }) => [name, nowText, given, valueText, isTicked]);
const sent = (all: Around, edits: Edits = {}) => bodyOf(7, rowsOf(all, edits), all, { isDone: true });

test("only what is new is ticked, and an empty answer takes nothing away", () => {
  const all = around([
    input("LName", "Demo"),
    input("Email", "ines.demo@example.com"),
    input("WirelessPhone", "503-555-0142"),
    input("HmPhone", ""),
    input("City", "Sampletown"),
    input("State", "or"),
    box("Gender", "Female"),
    box("PreferContactMethod", "Email", false),
    box("PreferContactMethod", "TextMessage"),
    box("StudentStatus", "Parttime"),
  ]);
  const rows = rowsOf(all);
  expect(short(rows)).toEqual([
    ["Last Name", "Demo", "Demo", "Demo", false],
    ["Gender", "Female", "Female", "Female", false],
    ["Wireless Phone", "(503)555-0142", "(503)555-0142", "(503)555-0142", false],
    ["E-mail", "ines@example.com", "ines.demo@example.com", "ines.demo@example.com", true],
    ["Preferred Contact", "None", "Text", "Text", true],
    ["Student Status", "", "Part-time", "Part-time", true],
    ["Same for entire family", "Yes", null, "Yes", true],
    ["City", "Sampletown", "Sampletown", "Sampletown", false],
    ["State", "OR", "OR", "OR", false],
    ["Home Phone", "(503)555-0140", "", "(503)555-0140", false],
  ]);
  expect(sent(all)).toEqual({
    Source: "Sheet",
    SheetNum: 7,
    Patient: { Email: "ines.demo@example.com", PreferContactMethod: "TextMessage", StudentStatus: "P" },
    IsImported: true,
  });
});

test("staff can change a value, take one away, and leave one out", () => {
  const all = around([input("Email", "x@example.com"), input("HmPhone", ""), input("ICEName", "Jay")]);
  const edits = { HmPhone: { value: "" }, Email: { isTicked: false }, ICEName: { value: "Jay Demo" } };
  expect(sent(all, edits)).toMatchObject({
    Patient: { HmPhone: "" },
    Note: { ICEName: "Jay Demo" },
    IsAddressSameForFamily: true,
  });
  expect(sent(all, { ...edits, family: { isTicked: false } })).not.toHaveProperty("IsAddressSameForFamily");
});

test("an address goes to the family as the form says", () => {
  const same = "addressAndHmPhoneIsSameEntireFamily";
  const moved = input("Address", "3 Sample Lane");
  expect(sent(around([moved, box(same, "", false)]))).not.toHaveProperty("IsAddressSameForFamily");
  const apart = chart({ IsAddressSameForFamily: false });
  expect(sent(around([input("Zip", "97000"), box(same, "")], {}, apart))).toMatchObject({
    IsAddressSameForFamily: true,
  });
  expect(sent(around([moved], {}, apart))).not.toHaveProperty("IsAddressSameForFamily");
});

test("a birth date that can't be read stops the import until it is changed", () => {
  const all = around([input("Birthdate", "14 or 15 March")]);
  const [row] = rowsOf(all);
  expect(row).toMatchObject({ valueText: "Invalid date", isTicked: true, fault: "Invalid date" });
  const [better] = rowsOf(all, { Birthdate: { value: "1979-03-15" } });
  expect(better).toMatchObject({ valueText: "03/15/1979", isTicked: true, fault: undefined });
  expect(sent(all, { Birthdate: { value: "" } }).Patient).toEqual({ Birthdate: null });
});

test("what is masked is no answer, and the API says whether two values differ", () => {
  const hidden = chart({ SSNDiffers: false, BirthdateDiffers: true }, {
    SSN: "xxx-xx-6789",
    Birthdate: undefined,
  } as object);
  const typed = rowsOf(around([input("SSN", "000-12-6789"), input("Birthdate", "3/15/1979")], {}, hidden));
  expect(rowIn(typed, "SSN")).toMatchObject({ isTicked: false, masked: "SSN", value: "000126789" });
  expect(rowIn(typed, "Birthdate")).toMatchObject({ isTicked: true, nowText: "Masked", value: "1979-03-15" });
  const masked = rowsOf(around([input("SSN", "xxx-xx-6789"), input("Birthdate", "xx/xx/xxxx")], {}, hidden));
  for (const row of masked) expect(row).toMatchObject({ isTicked: false, why: "The form has no new answer." });
});

test("a referral source is chosen, and one that is there stays", () => {
  const all = around([input("referredFrom", "a friend, Carla")]);
  expect(rowsOf(all)[0]).toMatchObject({ isTicked: false, why: "Choose the source first." });
  const edits = { referredFrom: { value: "191" } };
  expect(rowsOf(all, edits)[0]).toMatchObject({ isTicked: true, valueText: "Carla Model" });
  expect(sent(all, edits)).toMatchObject({ ReferralNum: 191 });
  const there = around(all.fields, {}, chart({ ReferredFrom: { RefAttachNum: 1, ReferralNum: 191 } }));
  expect(rowsOf(there)[0]).toMatchObject({ kind: "shown", nowText: "Carla Model", isTicked: false });
});

test("insurance is compared, also with the card, and never sent", () => {
  const read = {
    SubscriberName: "",
    SubscriberID: "",
    CarrierName: "Made-up Dental",
    CarrierPhone: "",
    EmployerName: "",
    GroupNum: "",
  };
  const card = { DocNum: 1, ImageCaptureType: "PrimaryInsFront" as const, DateCreated: null, Read: read };
  const all = around([input("ins1CarrierName", ""), input("ins1GroupNum", "")], {}, chart({ InsuranceCards: [card] }));
  const rows = rowsOf(all);
  expect(rowIn(rows, "ins1CarrierName").given).toBe("Made-up Dental");
  expect(hasNewInsurance(rows)).toBe(true);
  expect(sent(all)).toEqual({ Source: "Sheet", SheetNum: 7, IsImported: true });
});

const allergy = (AllergyNum: number, Description: string, more: object = {}) => ({
  AllergyNum,
  AllergyDefNum: 1,
  Description,
  Reaction: "",
  IsActive: true,
  ...more,
});
const problem = (DiseaseNum: number, Description: string, more: object = {}) =>
  ({ DiseaseNum, DiseaseDefNum: 1, Description, PatNote: "", ProbStatus: "Active", IsActive: true, ...more }) as never;
const medication = (MedicationPatNum: number, MedName: string, more: object = {}) =>
  ({
    MedicationPatNum,
    MedicationNum: 51,
    MedName,
    GenericName: null,
    PatNote: "",
    DateStart: null,
    DateStop: null,
    RxCui: null,
    IsActive: true,
    ...more,
  }) as never;

test("Other, and not what, is said to be looked at where the chart calls its own by a name", () => {
  const of = (Reaction: string) =>
    rowsOf(history([box("allergy:Other", "Y")], { Allergies: [allergy(1, "Other", { Reaction })] }));
  expect(of("Aspirin")[0]).toMatchObject({ name: "Other", isTicked: false });
  expect(of("Aspirin")[0]?.hint).toMatch(/says "Other", and not what\. The chart has “Aspirin”/);
  expect(of("")[0]?.hint).toBeUndefined();
});

test("the medical history stops, sets active again and adds, and stops first", () => {
  const all = history(
    [
      ...["Y", "N"].map((value) => box("allergy:Latex", value, value === "Y")),
      ...["Y", "N"].map((value) => box("allergy:Nuts", value, value === "N")),
      box("allergy:Dust", "N"),
      box("allergy:Pollen", "Y"),
      box("problem:Example condition", "N"),
      box("problem:Sample trouble", "Y", false),
    ],
    {
      Allergies: [allergy(1, "latex", { IsActive: false }), allergy(2, "Nuts")],
      Problems: [problem(3, "Example condition")],
    },
  );
  expect(short(rowsOf(all))).toEqual([
    ["Latex", "No", "Yes", "Yes", true],
    ["Nuts", "Yes", "No", "No", true],
    ["Dust", "", "No", "No", false],
    ["Pollen", "", "Yes", "Yes", true],
    ["Example condition", "Yes", "No", "No", true],
    ["Sample trouble", "", "", "", false],
  ]);
  // About these a person is asked once more, by their names.
  expect(stopsOf(rowsOf(all)).map(({ name }) => name)).toEqual(["Nuts", "Example condition"]);
  expect(stopsOf(rowsOf(all, { "allergy:Nuts": { isTicked: false } })).map(({ name }) => name)).toEqual([
    "Example condition",
  ]);
  expect(sent(all).Health).toEqual({
    Allergies: [
      { Do: "Stop", AllergyNum: 2 },
      { Do: "Reactivate", AllergyNum: 1 },
      { Do: "Add", Name: "Pollen", Unlisted: "Other" },
    ],
    Problems: [{ Do: "Stop", DiseaseNum: 3, KeepDateStop: true }],
    Medications: [],
  });
  const dust = rowsOf(all, { "allergy:Dust": { isTicked: true } });
  expect(rowIn(dust, "allergy:Dust")).toMatchObject({
    isTicked: false,
    why: "There is nothing to change on the chart.",
  });
});

test("a No to Other with several entries: staff choose which one", () => {
  const others = ["dust", "pollen"].map((Reaction, at) => allergy(at + 1, "Other", { Reaction }));
  const all = history([box("allergy:Other", "N")], { Allergies: others });
  const rows = rowsOf(all);
  expect(rows.map(({ name, isTicked }) => [name, isTicked])).toEqual([
    ["Other (dust)", false],
    ["Other (pollen)", false],
  ]);
  const key = rows[1]?.key ?? "";
  expect(sent(all, { [key]: { isTicked: true } }).Health?.Allergies).toEqual([{ Do: "Stop", AllergyNum: 2 }]);
});

test("medications go with their boxes, and a typed one is chosen from the list", () => {
  const all = history(
    [
      printed("inputMed1", "Samplium"),
      box("checkMed1", "N"),
      printed("inputMed2", "Sample tablets(Samplium)"),
      box("checkMed2", "Y"),
      input("inputMed3", "samplium 10"),
      input("inputMed4", ""),
    ],
    { Medications: [medication(8, "Samplium")] },
  );
  const rows = rowsOf(all);
  expect(short(rows)).toEqual([
    ["Samplium", "Yes", "No", "No", true],
    ["Sample tablets(Samplium)", "No", "Yes", "Yes", true],
    ["samplium 10", "", "Yes", "", false],
  ]);
  expect(rows[2]?.hint).toBe('Looks almost like "Samplium", which the patient has.');
  expect(sent(all, { inputMed3: { value: "51" } }).Health?.Medications).toEqual([
    { Do: "Stop", MedicationPatNum: 8 },
    { Do: "Add", MedicationNum: 52 },
    { Do: "Add", MedicationNum: 51 },
  ]);
});

test("one medication twice, in two strengths: nobody can tell which one is stopped", () => {
  const twice = ["morning", "evening"].map((PatNote, at) => medication(at + 1, "Samplium", { PatNote }));
  const one = history([printed("inputMed1", "Samplium"), box("checkMed1", "N")], { Medications: twice });
  expect(rowsOf(one).map(({ name, isTicked }) => [name, isTicked])).toEqual([
    ["Samplium (morning)", false],
    ["Samplium (evening)", false],
  ]);
  const both = [1, 2].flatMap((at) => [printed(`inputMed${at}`, "Samplium"), box(`checkMed${at}`, "N")]);
  expect(sent(history(both, { Medications: twice })).Health?.Medications).toEqual([
    { Do: "Stop", MedicationPatNum: 1 },
    { Do: "Stop", MedicationPatNum: 2 },
  ]);
});

test("what a colleague changed meanwhile is found", () => {
  const all = around([input("Email", "new@example.com"), input("Zip", "97000")]);
  const now = (patient: object) => rowsOf({ ...all, chart: chart({}, patient) });
  expect(changedSince(rowsOf(all), now({ Zip: "97001" }))).toEqual([]);
  expect(changedSince(rowsOf(all), now({ Email: "other@example.com" })).map(({ name }) => name)).toEqual(["E-mail"]);
});

test("numbers and dates as patients write them", () => {
  expect(["5035550142", "1-503-555-0142", "(503) 555-0142 home", "555-0142"].map(phoneText)).toEqual([
    "(503)555-0142",
    "1(503)555-0142",
    "(503)555-0142 home",
    "555-0142",
  ]);
  const read = (text: string, region = "en-US", isFromWeb = true) => birthdateOf(text, { isFromWeb, region, today });
  expect(read("3/4/79")).toBe("1979-03-04");
  expect(read("3/4/1979", "en-GB")).toBe("1979-04-03");
  expect(read("3/4/1979", "en-GB", false)).toBe("1979-03-04");
  expect(read("3/4/30")).toBe("1930-03-04");
  expect(read("soon")).toBeNull();
  expect(["xxx-xx-1234", "***", "000-12-3456"].map((one) => isMaskedNumber(one, "000-12-3456x"))).toEqual([
    true,
    true,
    false,
  ]);
  expect(["xx/xx/1979", "03/14/1979"].map(isMaskedDate)).toEqual([true, false]);
});
