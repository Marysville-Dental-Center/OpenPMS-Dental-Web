// SPDX-License-Identifier: AGPL-3.0-or-later
// The lines of an eForm in the import window: what is ticked at the start, what waits for a person, and what is sent.
import { describe, expect, test } from "vitest";
import { openedOf } from "../eform/draft";
import { type AroundEForm, bodyOfEForm, matchMedications, pendingOf, rowsOfEForm, vitalIn } from "./eform-rows";
import { type Chart, changedSince, type Edits, isNew, leftOutIn, stopsOf } from "./rows";

type Given = Parameters<typeof openedOf>[0]["Fields"];
const shownAt = "2026-12-29T10:00:00-08:00";
/** Before the form, and after it. */
const [before, after] = ["2026-11-02T09:00:00-08:00", "2026-12-30T09:00:00-08:00"];

const allergy = (AllergyNum: number, Description: string, more: Partial<Chart["Allergies"][number]> = {}) => ({
  AllergyNum,
  AllergyDefNum: 1,
  Description,
  Reaction: "",
  IsActive: true,
  DateTStamp: before,
  ...more,
});
const medication = (MedicationPatNum: number, MedName: string, PatNote = "", DateTStamp = before) => ({
  MedicationPatNum,
  MedicationNum: 51,
  MedName,
  GenericName: null,
  PatNote,
  DateStart: null,
  DateStop: null,
  RxCui: null,
  IsActive: true,
  DateTStamp,
});
const person = (PatNum: number, FName: string) => ({
  PatNum,
  FName,
  LName: "Demo",
  MiddleI: "",
  Preferred: "",
  PatStatus: "Patient" as const,
});
const chartOf = (more: Partial<Chart> = {}): Chart =>
  ({
    PatNum: 912,
    Patient: {
      PatStatus: "Patient",
      LName: "Demo",
      FName: "Ines",
      MiddleI: "",
      Preferred: "",
      Gender: "Female",
      Position: "Single",
      Birthdate: "1979-03-14",
      SSN: "xxx-xx-6789",
      WkPhone: "",
      WirelessPhone: "(503)555-0142",
      Email: "ines@example.com",
      PreferContactMethod: "None",
      PreferConfirmMethod: "None",
      PreferRecallMethod: "None",
      StudentStatus: "",
      Address: "",
      Address2: "",
      City: "",
      State: "",
      Zip: "",
      HmPhone: "",
    },
    Note: { ICEName: "", ICEPhone: "" },
    IsAddressSameForFamily: true,
    Members: [person(912, "Ines"), person(911, "Jay")],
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
  }) as Chart;

const aroundOf = (
  fields: Given,
  chart: Partial<Chart> = {},
  { hidden = [], ...more }: Partial<Omit<AroundEForm, "hidden">> & { hidden?: number[] } = {},
): AroundEForm => ({
  sheet: { SheetType: "PatientForm", IsWebForm: false },
  fields: [],
  chart: chartOf(chart),
  lists: {
    Referrals: [
      { ReferralNum: 31, FName: "Carla", MName: "", LName: "Sample", IsHidden: false },
      { ReferralNum: 32, FName: "Two", MName: "", LName: "Alike", IsHidden: false },
      { ReferralNum: 33, FName: "Two", MName: "", LName: "Alike", IsHidden: false },
    ],
    Medications: [{ MedicationNum: 51, MedName: "Samplium", GenericNum: 51, IsHidden: false }],
    allergies: ["Made-up latex", "Made-up pills"],
    DiseaseDefs: [{ DiseaseName: "Made-up asthma", IsHidden: false }],
  },
  known: {
    allergies: ["Made-up latex", "Made-up pills", "Made-up old one", "Other"],
    problems: ["Made-up asthma", "Other"],
  },
  region: "en-US",
  today: "2026-12-31",
  form: { EFormNum: 761, PatNum: 912, Status: "None", DateTimeShown: shownAt },
  given: openedOf({ EForm: {}, Fields: fields, Signatures: [], IsAutoImportDue: false }, null).fields,
  hidden: new Set(hidden.map(String)),
  takenOn: "2026-12-29",
  family: {
    people: [
      { PatNum: 911, name: "Jay Demo" },
      { PatNum: 912, name: "Ines Demo" },
    ],
    insurances: [],
  },
  picked: new Map(),
  patFields: { defs: [], items: [] },
  asOther: { allergies: true, problems: true },
  ...more,
});
let last = 0;
const field = (
  FieldType: NonNullable<Given[number]["FieldType"]>,
  DbLink: string,
  ValueString: string,
  more: Partial<Given[number]> = {},
) => ({
  EFormFieldNum: ++last,
  FieldType,
  DbLink,
  ValueString,
  ValueLabel: DbLink,
  ...more,
});
const text = (link: string, value: string, more = {}) => field("TextField", link, value, more);
const box = (link: string, value: string, more = {}) => field("CheckBox", link, value, more);
const yesNo = (link: string, value: string, more = {}) => field("RadioButtons", link, value, more);

/** Each line in short: its name, what it does, and whether it is ticked. */
const short = (around: AroundEForm, edits: Edits = {}) =>
  rowsOfEForm(around, edits).map(({ name, valueText, isTicked }) => [name, valueText, isTicked]);
const sent = (around: AroundEForm, edits: Edits = {}) =>
  bodyOfEForm(rowsOfEForm(around, edits), around, { isDone: true });

test("the patient's own: what differs is ticked, what is empty takes nothing away, and a masked number is no answer", () => {
  const around = aroundOf([
    text("FName", "Ines"),
    text("Email", "ines.demo@example.com"),
    text("WirelessPhone", ""),
    field("DateField", "Birthdate", "03/14/1979"),
    yesNo("Position", "Married"),
    yesNo("StudentStatus", "F"),
    text("SSN", "xxx-xx-6789"),
    text("ICEName", "Jay Demo"),
    text("referredFrom", "carla sample"),
  ]);
  expect(
    rowsOfEForm(around)
      .filter(isNew)
      .map(({ name, valueText }) => [name, valueText]),
  ).toEqual([
    ["Position", "Married"],
    ["E-mail", "ines.demo@example.com"],
    ["Referred From", "Carla Sample"],
    ["Student Status", "Full-time"],
    ["ICE Name", "Jay Demo"],
  ]);
  expect(sent(around)).toEqual({
    Source: "EForm",
    EFormNum: 761,
    Patient: { Email: "ines.demo@example.com", Position: "Married", StudentStatus: "F" },
    Note: { ICEName: "Jay Demo" },
    ReferralNum: 31,
    IsImported: true,
  });
});

test("of two sources of one name somebody chooses", () => {
  const [row] = rowsOfEForm(aroundOf([text("referredFrom", "Two Alike")]));
  expect(row).toMatchObject({ isTicked: false, why: "Choose the source first." });
});

test("a hidden answer is offered, named as hidden and not ticked; the question that shows counts before it", () => {
  const hiddenOne = text("Email", "old@example.com");
  const pills = box("allergy:Made-up pills", "X");
  const around = aroundOf(
    [hiddenOne, pills, box("allergy:Made-up latex", "")],
    {},
    { hidden: [hiddenOne.EFormFieldNum, pills.EFormFieldNum] },
  );
  const rows = rowsOfEForm(around);
  expect(rows.map(({ name, isTicked }) => [name, isTicked])).toEqual([
    ["E-mail", false],
    ["Made-up pills", false],
  ]);
  for (const { hint } of rows) expect(hint).toMatch(/doesn't show this question any more/);
  // Somebody may still tick it.
  expect(sent(around, { Email: { isTicked: true } }).Patient).toEqual({ Email: "old@example.com" });
  const both = aroundOf([hiddenOne, text("Email", "new@example.com")], {}, { hidden: [hiddenOne.EFormFieldNum] });
  expect(rowsOfEForm(both).map(({ value, isTicked }) => [value, isTicked])).toEqual([["new@example.com", true]]);
});

test("boxes: one that is checked adds, and one that isn't stops only what the patient was shown there", () => {
  const Allergies = [
    allergy(1, "Made-up pills"),
    allergy(2, "Made-up latex", { DateTStamp: after }),
    allergy(3, "Made-up dust"),
  ];
  const fields = [box("allergy:Made-up pills", ""), box("allergy:Made-up latex", ""), box("allergy:Made-up gold", "X")];
  const around = aroundOf(fields, { Allergies });
  expect(short(around)).toEqual([
    ["Made-up pills", "Make inactive", true],
    ["Made-up latex", "Make inactive", false],
    ["Made-up dust", "", false],
    ["Made-up gold", "Add", true],
  ]);
  expect(sent(around).Health).toEqual({
    Allergies: [
      { Do: "Stop", AllergyNum: 1 },
      { Do: "Add", Name: "Made-up gold", Unlisted: "Other" },
    ],
  });
  // Filled on another device: nobody knows what it showed.
  const filled = { ...around, form: { ...around.form, Status: "Filled" } };
  expect(short(filled)[0]).toEqual(["Made-up pills", "Make inactive", false]);
});

test("Yes and No: a No stops, no answer changes nothing, and nobody guesses which Other is meant", () => {
  const Allergies = [
    allergy(1, "Made-up pills"),
    allergy(2, "Made-up latex"),
    allergy(3, "Other", { Reaction: "Dust" }),
    allergy(4, "Other", { Reaction: "Gold" }),
    allergy(5, "Made-up dye", { DateTStamp: after }),
  ];
  const fields = [
    yesNo("allergy:Made-up pills", "N"),
    yesNo("allergy:Made-up latex", ""),
    yesNo("allergy:Other", "N"),
    yesNo("allergy:Made-up dye", "N"),
  ];
  // A No is an answer, wherever the form was filled.
  const around = aroundOf(
    fields,
    { Allergies },
    { form: { EFormNum: 761, PatNum: 912, Status: "Filled", DateTimeShown: shownAt } },
  );
  expect(short(around)).toEqual([
    ["Made-up pills", "Make inactive", true],
    ["Made-up latex", "", false],
    ["Other - Dust", "Make inactive", false],
    ["Other - Gold", "Make inactive", false],
    ["Made-up dye", "Make inactive", false],
  ]);
});

test("Other, and not what, is a line to look at, whatever the chart calls its own", () => {
  const Allergies = [allergy(1, "Other", { Reaction: "Aspirin" })];
  const rowsFor = (field: ReturnType<typeof box>, chart: object) => rowsOfEForm(aroundOf([field], chart));
  for (const field of [box("allergy:Other", "X"), yesNo("allergy:Other", "Y"), text("allergiesOther", "other")]) {
    const [known, vague, ...others] = rowsFor(field, { Allergies });
    expect([known?.name, known?.given, known?.isTicked]).not.toContain("Yes");
    expect(vague).toMatchObject({ name: "Other", given: "Yes", nowText: "", isTicked: false, kind: "shown" });
    expect(vague?.hint).toBe(
      'The form says "Other", and not what. The chart has “Aspirin”, which may be another one. Ask the patient.',
    );
    expect(others).toEqual([]);
  }
  // Nothing in the chart yet: it is offered, and nobody has ticked it.
  const [alone] = rowsFor(box("allergy:Other", "X"), {});
  expect(alone).toMatchObject({ name: "Other", valueText: "Add", isTicked: false, hint: expect.stringMatching(/Ask/) });
  // The chart is as vague as the form, as after this very form: there is nothing to ask.
  const same = rowsFor(box("allergy:Other", "X"), { Allergies: [allergy(1, "Other")] });
  expect(same.map(({ name, given, hint }) => [name, given, hint])).toEqual([["Other", "Yes", undefined]]);
  // Typed with its name it is the chart's own.
  expect(short(aroundOf([text("allergiesOther", "aspirin")], { Allergies }))).toEqual([["Other - Aspirin", "", false]]);
  const Problems = [{ DiseaseNum: 1, Description: "Other", PatNote: "Made-up cough", IsActive: true }] as never;
  expect(rowsFor(box("problem:Other", "X"), { Problems }).at(-1)?.hint).toMatch(/“Made-up cough”/);
});

test("None names each active one, and not what came after the form; None beside a name stops nothing", () => {
  const Allergies = [allergy(1, "Made-up pills"), allergy(2, "Made-up latex", { DateTStamp: after })];
  const none = box("allergiesNone", "X");
  expect(short(aroundOf([none], { Allergies }))).toEqual([
    ["Made-up pills", "Make inactive", true],
    ["Made-up latex", "Make inactive", false],
  ]);
  const both = rowsOfEForm(aroundOf([none, text("allergiesOther", "Made-up gold")], { Allergies }));
  expect(both.map(({ name, isTicked }) => [name, isTicked])).toEqual([
    ["Made-up pills", false],
    ["Made-up latex", false],
    ["Made-up gold", true],
    ["No allergies", false],
  ]);
  for (const { hint } of both.slice(0, 3)) expect(hint).toMatch(/"None".*ask the patient/);
  expect(both[3]?.hint).toMatch(/names some.*ask the patient/);
});

test("typed names: what the chart has isn't added again, what it has and the form lacks is asked about, and never ticked", () => {
  const Allergies = [
    allergy(1, "Made-up pills"),
    allergy(2, "Other", { Reaction: "Dust" }),
    allergy(3, "Made-up dye"),
    allergy(4, "Made-up one, with a comma"),
  ];
  const typed = text("allergiesOther", "made-up PILLS, dust, Made-up latex, Gold, gold");
  const rows = rowsOfEForm(aroundOf([typed], { Allergies }));
  expect(rows.map(({ name, valueText, isTicked }) => [name, valueText, isTicked])).toEqual([
    ["Made-up pills", "", false],
    ["Other - Dust", "", false],
    ["Made-up dye", "Make inactive", false],
    ["Made-up one, with a comma", "", false],
    ["Made-up latex", "Add", true],
    ["Gold", "Add", true],
  ]);
  expect(rows[2]?.hint).toMatch(/Ask the patient/);
  expect(rows[5]?.unlisted).toEqual({ toList: false, hasOther: true });
  expect(rows[4]?.unlisted).toBeUndefined();
  // The practice doesn't want that by itself: it is offered.
  const strict = aroundOf([typed], { Allergies }, { asOther: { allergies: false, problems: true } });
  expect(short(strict).slice(-2)).toEqual([
    ["Made-up latex", "Add", true],
    ["Gold", "Add", false],
  ]);
});

describe("a name typed beside its own box or question", () => {
  const pills = "Made-up pills";
  const inChart = { Allergies: [allergy(1, pills)] };
  const given = (around: AroundEForm) =>
    rowsOfEForm(around).map((row) => [row.name, row.valueText, row.isTicked, row.given]);

  test.each([pills, "made-up PILLS"])("the box is empty: %s counts as any name that was typed", (typed) => {
    for (const empty of [box(`allergy:${pills}`, ""), yesNo(`allergy:${pills}`, "")]) {
      expect(short(aroundOf([empty, text("allergiesOther", typed)]))).toEqual([[typed, "Add", true]]);
      // The patient wrote it, so nothing offers to take it away.
      expect(short(aroundOf([empty, text("allergiesOther", typed)], inChart))).toEqual([[pills, "", false]]);
    }
  });

  test.each([pills, "made-up PILLS"])("the question says No: %s is shown with both, and a person decides", (typed) => {
    const around = aroundOf([yesNo(`allergy:${pills}`, "N"), text("allergiesOther", typed)]);
    expect(given(around)).toEqual([[typed, "Add", false, `No, and written: ${typed}`]]);
    const has = aroundOf([yesNo(`allergy:${pills}`, "N"), text("allergiesOther", typed)], inChart);
    expect(given(has)).toEqual([[pills, "Make inactive", false, `No, and written: ${typed}`]]);
    for (const one of [around, has]) expect(rowsOfEForm(one)[0]?.hint).toMatch(/says both.*ask the patient/i);
  });

  test("its question isn't shown any more: the No that stands in it is no answer", () => {
    const question = yesNo(`allergy:${pills}`, "N");
    const around = aroundOf([question, text("allergiesOther", pills)], {}, { hidden: [question.EFormFieldNum] });
    expect(short(around)).toEqual([[pills, "Add", true]]);
    const has = aroundOf([question, text("allergiesOther", pills)], inChart, { hidden: [question.EFormFieldNum] });
    expect(short(has)).toEqual([[pills, "", false]]);
  });

  test("the box is ticked, or its answer can't be told: one line, the box's own", () => {
    const Gold = box("allergy:Made-up gold", "X");
    expect(short(aroundOf([Gold, text("allergiesOther", "made-up gold")]))).toEqual([["Made-up gold", "Add", true]]);
    const unclear = { ...yesNo("allergy:Made-up gold", "Ja"), PickListVis: "Ja|Nein", PickListDb: "Ja|Nein" };
    expect(short(aroundOf([unclear, text("allergiesOther", "Made-up gold")]))).toEqual([
      ["Made-up gold", "Add", false],
    ]);
  });

  test("what was typed into a field that isn't shown any more is offered with a word, and never ticked", () => {
    const type = text("problemsOther", "Made-up tobacco");
    const rows = rowsOfEForm(
      aroundOf([type, text("problemsOther", "Made-up cough")], {}, { hidden: [type.EFormFieldNum] }),
    );
    expect(rows.map(({ name, isTicked }) => [name, isTicked])).toEqual([
      ["Made-up tobacco", false],
      ["Made-up cough", true],
    ]);
    expect(rows[0]?.hint).toMatch(/doesn't show this question any more/);
  });

  test("a form with two fields for other problems: what stands in each has its line", () => {
    const first = text("problemsOther", "Made-up tobacco");
    const second = text("problemsOther", "Made-up cough, Made-up TOBACCO");
    const own = box("problem:Made-up cough", "");
    expect(short(aroundOf([first, own, second]))).toEqual([
      ["Made-up tobacco", "Add", true],
      ["Made-up cough", "Add", true],
    ]);
    expect(short(aroundOf([text("problemsOther", ""), own, second])).map(([name]) => name)).toEqual([
      "Made-up cough",
      "Made-up TOBACCO",
    ]);
  });
});

test("a form with two lists of medications: what stands on either is there, and each is added once", () => {
  const list = (names: readonly string[]) =>
    field("MedicationList", "", JSON.stringify(names.map((MedName) => ({ MedName, StrengthFreq: "" }))), {
      ValueLabel: "{}",
    });
  const Medications = [medication(1, "Made-up one"), medication(2, "Made-up two"), medication(3, "Made-up three")];
  const two = aroundOf([list(["Made-up one", "Made-up new"]), list(["Made-up TWO", "made-up NEW"])], { Medications });
  expect(short(two).map(([name, does]) => [name, does])).toEqual([
    ["Made-up one", ""],
    ["Made-up two", ""],
    ["Made-up three", "Make inactive"],
    ["Made-up new", "Add"],
  ]);
  // A text instead of a list doesn't say what was left out.
  const words = field("MedicationList", "", "as before", { ValueLabel: "{}" });
  expect(short(aroundOf([list(["Made-up one"]), words], { Medications }))[2]?.[1]).toBe("");
});

test("problems go the same way, by their own numbers", () => {
  const Problems = [
    {
      DiseaseNum: 7,
      DiseaseDefNum: 53,
      Description: "Made-up asthma",
      PatNote: "",
      ProbStatus: "Active" as const,
      IsActive: true,
      DateTStamp: before,
    },
  ];
  const around = aroundOf([yesNo("problem:Made-up asthma", "N"), text("problemsOther", "Made-up cough")], { Problems });
  expect(sent(around).Health).toEqual({
    Problems: [
      { Do: "Stop", DiseaseNum: 7 },
      { Do: "Add", Name: "Made-up cough", Unlisted: "Other" },
    ],
  });
});

// ---- Medications ----

const list = (lines: [string, string][], layout: object = {}) =>
  field("MedicationList", "", JSON.stringify(lines.map(([MedName, StrengthFreq]) => ({ MedName, StrengthFreq }))), {
    ValueLabel: JSON.stringify(layout),
  });

test("each line of the list goes with one medication: the same strength first, and what is left over is new, once", () => {
  const ofPatient = [
    { name: "Samplium", note: "5 mg" },
    { name: "samplium", note: "10 mg" },
  ];
  const line = (MedName: string, StrengthFreq: string) => ({ MedName, StrengthFreq });
  const { matches, added } = matchMedications(ofPatient, [
    line("Samplium", "10 mg"),
    line("Samplium", "20 mg"),
    line("Testol", "1"),
    line("testol", "2"),
    line(" ", "3"),
  ]);
  expect(matches.map(({ strengths }) => strengths)).toEqual([["20 mg"], ["10 mg"]]);
  expect(added).toEqual([{ name: "Testol", strengths: ["1", "2"], isOnForm: true }]);
});

test("what the list lacks is stopped only if the patient was shown it, and a list that was never filled says nothing", () => {
  const Medications = [
    medication(1, "Samplium", "one a day"),
    medication(2, "Testol", "", after),
    medication(3, "Demorin"),
  ];
  const around = aroundOf(
    [
      list([
        ["Demorin", ""],
        ["Inventol", "5 mg"],
      ]),
    ],
    { Medications },
  );
  expect(short(around)).toEqual([
    ["Samplium", "Make inactive", true],
    ["Testol", "Make inactive", false],
    ["Demorin", "", false],
    ["Inventol", "Add", true],
  ]);
  expect(stopsOf(rowsOfEForm(around)).map(({ name }) => name)).toEqual(["Samplium"]);
  expect(sent(around).Health).toEqual({
    Medications: [
      { Do: "Stop", MedicationPatNum: 1 },
      { Do: "Add", Name: "Inventol" },
    ],
  });
  expect(short(aroundOf([list([], { PrefillCol1: false })], { Medications }))[0]).toEqual([
    "Samplium",
    "Make inactive",
    false,
  ]);
  const never = field("MedicationList", "", "");
  expect(short(aroundOf([never], { Medications })).every(([, does]) => does === "")).toBe(true);
});

test("a strength goes into the note once, however often the form is imported", () => {
  const layout = { ImportCol2AppendDate: true };
  const form = list([["Samplium", "10 mg"]], layout);
  const first = aroundOf([form], { Medications: [medication(1, "Samplium", "one a day")] });
  const Text = "one a day\r\n12/31/2026-10 mg";
  expect(sent(first).Health).toEqual({ Medications: [{ Do: "SetNote", MedicationPatNum: 1, Text }] });
  // Another day, and the chart has what was imported.
  const again = aroundOf([form], { Medications: [medication(1, "Samplium", Text)] }, { today: "2027-01-04" });
  expect(sent(again)).not.toHaveProperty("Health");
  // What the form was filled with and nobody changed is no news either.
  const same = aroundOf([form], { Medications: [medication(1, "Samplium", "10 mg")] });
  expect(sent(same)).not.toHaveProperty("Health");
  const over = list([["Samplium", "10 mg"]], { ImportCol2Overwrite: true });
  expect(sent(aroundOf([over], { Medications: [medication(1, "Samplium", "one a day")] })).Health).toEqual({
    Medications: [{ Do: "SetNote", MedicationPatNum: 1, Text: "10 mg" }],
  });
});

// ---- Insurance ----

const choice = (answer: string) => field("InsPick", "ins1PlanFromList", answer, { ValueLabel: "First insurance" });
const under = { ConditionalParent: "First insurance", ConditionalValue: "New" };

test("a new insurance waits with what hangs on the choice; without a relationship somebody chooses it first", () => {
  const fields = [
    choice("New"),
    field("PatientList", "", "911", under),
    text("ins1CarrierName", "Made-up Dental", under),
    text("ins1SubscriberID", "EX 47-11", under),
  ];
  const around = aroundOf(fields);
  const [row] = rowsOfEForm(around);
  expect(row).toMatchObject({
    kind: "relation",
    isTicked: false,
    given: "Made-up Dental, subscriber: Jay Demo, ID: EX 47-11",
  });
  expect(row?.choices?.some(({ value }) => value === "Self")).toBe(false);
  const edits = { [row?.key ?? ""]: { value: "Spouse" } };
  expect(pendingOf(rowsOfEForm(around, edits)).map(({ body }) => body)).toEqual([
    {
      PatNum: 912,
      PatNumSubscriber: 911,
      Ordinal: 1,
      CarrierName: "Made-up Dental",
      SubscriberID: "EX4711",
      EFormNum: 761,
      Relationship: "Spouse",
    },
  ]);
  expect(sent(around, edits)).toEqual({ Source: "EForm", EFormNum: 761, IsImported: true });
});

test("an insurance that lacks something, is there already or is gone can't be ticked, and says why", () => {
  const hintOf = (fields: Given, chart: Partial<Chart> = {}, more = {}) => {
    const [row] = rowsOfEForm(aroundOf(fields, chart, more));
    expect(row).toMatchObject({ kind: "shown", isTicked: false });
    return row?.hint;
  };
  const self = yesNo("ins1Relat", "Self", under);
  expect(hintOf([choice("New"), self])).toMatch(/subscriber ID is blank/);
  expect(hintOf([choice("New"), text("ins1CarrierName", "Made-up Dental", under)])).toMatch(/No subscriber/);
  expect(hintOf([choice("InsSubNum:12")])).toMatch(/isn't there any more/);
  expect(leftOutIn(rowsOfEForm(aroundOf([choice("InsSubNum:12")])), {})).toHaveLength(1);
  const picked = new Map([
    ["InsSubNum:12", { PatNumSubscriber: 911, CarrierName: "Made-up Dental", SubscriberID: "EX1", GroupNum: "G7" }],
  ]);
  const waiting = { PatNumSubscriber: 911, CarrierName: "made-up dental", SubscriberID: "ex-1" };
  expect(hintOf([choice("InsSubNum:12")], { InsPendings: [waiting] }, { picked })).toMatch(/waits already/);
  const [row] = rowsOfEForm(aroundOf([choice("InsSubNum:12")], {}, { picked }));
  expect(row?.does?.item).toMatchObject({ PatNumSubscriber: 911, GroupNum: "G7", SubscriberID: "EX1" });
});

// ---- Vital signs and patient fields ----

test.each([
  ["Height", `5'10"`, 70],
  ["Height", "5 ft 10 in", 70],
  ["Height", "64 inches", 64],
  ["Height", "5'14", "not a number"],
  ["Weight", "160 lbs", 160],
  ["Weight", "70,5", 70.5],
  ["BpSystolic", "120 mmHg", 120],
  ["BpSystolic", "12", "outside 50 to 300"],
  ["Pulse", "72.5", "not a whole number"],
  ["Pulse", "fast", "not a number"],
] as const)("%s: %s", (name, typed, read) => expect(vitalIn(name, typed)).toBe(read));

test("vital signs are one record of the form's day; what can't be read waits until somebody corrects it", () => {
  const around = aroundOf([text("vitalBpSystolic", "80"), text("vitalBpDiastolic", "120"), text("vitalPulse", "fast")]);
  expect(short(around)).toEqual([
    ["BP Systolic", "80", false],
    ["BP Diastolic", "120", true],
    ["Pulse", "fast", false],
  ]);
  const edits = { "vital BpSystolic": { value: "130" }, "vital Pulse": { value: "72" } };
  expect(sent(around, edits).Health).toEqual({
    Vitals: { DateTaken: "2026-12-29", BpSystolic: 130, BpDiastolic: 120, Pulse: 72 },
  });
  expect(rowsOfEForm(around, { "vital Pulse": { value: "slow" } })[2]).toMatchObject({
    isTicked: true,
    fault: "It can't be taken: not a number.",
  });
});

test("patient fields by their kind; a box that isn't checked takes nothing away by itself", () => {
  const defs = [
    { PatFieldDefNum: 1, FieldName: "Made-up hobby", FieldType: "Text" as const },
    { PatFieldDefNum: 2, FieldName: "Made-up member", FieldType: "Checkbox" as const },
    { PatFieldDefNum: 3, FieldName: "Made-up color", FieldType: "PickList" as const },
    { PatFieldDefNum: 4, FieldName: "Made-up fee", FieldType: "Currency" as const },
  ];
  const items = [{ PatFieldDefNum: 3, Name: "Blue" }];
  const around = aroundOf(
    [
      text("PatField:Made-up hobby", "Chess"),
      box("PatField:Made-up member", ""),
      yesNo("PatField:Made-up color", "blue"),
      text("PatField:Made-up fee", "12.5"),
      text("PatField:Gone", "x"),
    ],
    { PatFields: [{ PatFieldNum: 1, FieldName: "Made-up member", FieldValue: "1" }] },
    { patFields: { defs, items } },
  );
  expect(short(around)).toEqual([
    ["Made-up hobby", "Chess", true],
    ["Made-up member", "Not checked", false],
    ["Made-up color", "Blue", true],
    ["Made-up fee", "12.50", true],
    ["Gone", "", false],
  ]);
  expect(sent(around, { "field made-up member": { isTicked: true } }).PatFields).toEqual([
    { FieldName: "Made-up hobby", FieldValue: "Chess" },
    { FieldName: "Made-up member", FieldValue: "" },
    { FieldName: "Made-up color", FieldValue: "Blue" },
    { FieldName: "Made-up fee", FieldValue: "12.50" },
  ]);
});

test("what a colleague has changed meanwhile is found, also an allergy that is no longer active", () => {
  const fields = [box("allergiesNone", "X")];
  const mine = rowsOfEForm(aroundOf(fields, { Allergies: [allergy(1, "Made-up pills"), allergy(2, "Made-up dye")] }));
  const now = rowsOfEForm(aroundOf(fields, { Allergies: [allergy(1, "Made-up pills")] }));
  expect(changedSince(mine, now).map(({ name }) => name)).toEqual(["Made-up dye"]);
});

// ---- Names that the practice's list lacks: the cases that both programs and the server share ----

const sentFor = (around: AroundEForm, edits: Edits = {}) =>
  bodyOfEForm(rowsOfEForm(around, edits), around, { isDone: true }).Health?.Allergies ?? [];

test.each([
  ["typed", text("allergiesOther", "Kiwi")],
  ["a box", yesNo("allergy:Kiwi", "Y")],
])(
  "%s: a name that the list lacks goes in as Other in the patient's words, and into the list only when somebody says so",
  (_, one) => {
    const around = aroundOf([one]);
    const [row] = rowsOfEForm(around);
    expect([row?.name, row?.isTicked, row?.unlisted]).toEqual(["Kiwi", true, { toList: false, hasOther: true }]);
    expect(sentFor(around)).toEqual([{ Do: "Add", Name: "Kiwi", Unlisted: "Other" }]);
    const key = row?.key ?? "";
    expect(sentFor(around, { [key]: { toList: true } })).toEqual([{ Do: "Add", Name: "Kiwi", Unlisted: "Definition" }]);
    expect(sentFor(around, { [key]: { toList: false } })).toEqual([{ Do: "Add", Name: "Kiwi", Unlisted: "Other" }]);
  },
);

test("the words stay as the patient wrote them, and what the chart has under Other isn't added twice", () => {
  expect(sentFor(aroundOf([text("allergiesOther", "pÉnicilin (pink ones)")]))).toEqual([
    { Do: "Add", Name: "pÉnicilin (pink ones)", Unlisted: "Other" },
  ]);
  const Allergies = [allergy(2, "Other", { Reaction: "Kiwi" })];
  for (const one of [text("allergiesOther", "kiwi"), yesNo("allergy:Kiwi", "Y")])
    expect(sentFor(aroundOf([one], { Allergies }))).toEqual([]);
  // No to it means that one, by its words.
  expect(sentFor(aroundOf([yesNo("allergy:Kiwi", "N")], { Allergies }))).toEqual([{ Do: "Stop", AllergyNum: 2 }]);
});

test("a hidden name of the list is the practice's too, and Other alone says nothing", () => {
  const [hidden] = rowsOfEForm(aroundOf([text("allergiesOther", "made-up OLD one")]));
  expect([hidden?.isTicked, hidden?.unlisted]).toEqual([true, undefined]);
  const [vague] = rowsOfEForm(aroundOf([yesNo("allergy:Other", "Y")]));
  expect([vague?.isTicked, vague?.unlisted]).toEqual([false, undefined]);
});

test("the list has no Other: the name can only be added to the list, and is named when it would be left out", () => {
  const known = { allergies: ["Made-up latex"], problems: [] };
  const around = aroundOf([text("allergiesOther", "Kiwi, Made-up latex")], {}, { known });
  const rows = rowsOfEForm(around);
  expect(rows.map(({ name, isTicked }) => [name, isTicked])).toEqual([
    ["Kiwi", false],
    ["Made-up latex", true],
  ]);
  expect(rows[0]?.why).toMatch(/has no “Other”/);
  expect(leftOutIn(rows, {}).map(({ name }) => name)).toEqual(["Kiwi"]);
  const edits: Edits = { [rows[0]?.key ?? ""]: { toList: true } };
  expect(leftOutIn(rowsOfEForm(around, edits), edits)).toEqual([]);
  expect(sentFor(around, edits)).toContainEqual({ Do: "Add", Name: "Kiwi", Unlisted: "Definition" });
  // Where the practice doesn't take such names it is said too, until somebody has decided it.
  const strict = aroundOf([text("allergiesOther", "Kiwi")], {}, { asOther: { allergies: false, problems: true } });
  expect(leftOutIn(rowsOfEForm(strict), {})).toHaveLength(1);
  const decided: Edits = { [rowsOfEForm(strict)[0]?.key ?? ""]: { isTicked: false } };
  expect(leftOutIn(rowsOfEForm(strict, decided), decided)).toEqual([]);
});

// ---- A question of the practice's own, and how its choices are stored ---------------------------------------------------------------------

/** What is shown, what is stored, the two answers as they are stored, and how each is read: Y, N, or ? for a person. */
const ways: readonly (readonly [shown: string, stored: string, first: string, second: string, read: string])[] = [
  ["Yes|No", "Y|N", "Y", "N", "YN"],
  ["Yes|No", "Yes|No", "Yes", "No", "YN"],
  ["Yes|No", "yes|no", "yes", "no", "YN"],
  ["Yes|No", "YES|NO", "YES", "NO", "YN"],
  ["Yes|No", "|", "Yes", "No", "YN"],
  ["Yes|No", "", "Yes", "No", "YN"],
  ["Yes|No", "1|0", "1", "0", "YN"],
  ["No|Yes", "No|Yes", "Yes", "No", "YN"],
  ["Yes|No", " Yes | No ", " Yes ", " No ", "YN"],
  ["No|Yes", "Y|N", "Y", "N", "??"],
  ["Si|No", "Si|No", "Si", "No", "?N"],
  ["S\u00ed|No", "|", "S\u00ed", "No", "?N"],
  ["Ja|Nein", "Ja|Nein", "Ja", "Nein", "??"],
  ["Sometimes|Never", "", "Sometimes", "Never", "??"],
  ["Yes|No|Not sure", "Y|N|U", "U", "N", "?N"],
];
const cases = ways.flatMap(([shown, stored, first, second, read]) =>
  [first, second].flatMap((answer, at) =>
    (["allergy:Made-up latex", "problem:Made-up asthma"] as const).map(
      (link) => [shown, stored, answer, read[at] as string, link] as const,
    ),
  ),
);
const practiceOwn = (link: string, PickListVis: string, PickListDb: string, answer: string, more = {}) =>
  yesNo(link, answer, { PickListVis, PickListDb, ValueLabel: "Do you have it?", AutoImport: true, ...more });
const chartWith = (link: string): Partial<Chart> =>
  link.startsWith("allergy:")
    ? { Allergies: [allergy(1, "Made-up latex")] }
    : {
        Problems: [
          {
            DiseaseNum: 1,
            DiseaseDefNum: 1,
            Description: "Made-up asthma",
            PatNote: "",
            IsActive: true,
            DateTStamp: before,
          },
        ] as never,
      };

test.each(cases)("shown %s, stored “%s”, answered “%s”: read as %s (%s)", (shown, stored, answer, read, link) => {
  const given = practiceOwn(link, shown, stored, answer);
  const nothing = aroundOf([given]);
  // The chart doesn't have it. Every answer has its line, with the question and the patient's own word.
  const [line, ...others] = rowsOfEForm(nothing);
  expect(others).toEqual([]);
  expect(line).toMatchObject({ name: link.split(":")[1], question: "Do you have it?", isTicked: read === "Y" });
  expect(line?.given).toBeTruthy();
  expect(line?.valueText).toBe(read === "N" ? "" : "Add");
  expect(leftOutIn(rowsOfEForm(nothing), {})).toHaveLength(read === "?" ? 1 : 0);
  if (read === "?") expect(line?.hint).toContain(`“${line?.given}”`);
  // The chart has it: a No would stop it, and what nobody can tell does nothing by itself.
  const there = aroundOf([given], chartWith(link));
  expect(rowsOfEForm(there)).toMatchObject([
    { valueText: read === "Y" ? "" : "Make inactive", isTicked: read === "N", question: "Do you have it?" },
  ]);
  expect(leftOutIn(rowsOfEForm(there), {})).toHaveLength(read === "?" ? 1 : 0);
});

test("a stored Y whose choice reads No is never offered as a Yes", () => {
  const [line] = rowsOfEForm(aroundOf([practiceOwn("allergy:Made-up latex", "No|Yes", "Y|N", "Y")]));
  expect(line).toMatchObject({ given: "No", isTicked: false });
});

test("None beside an answer that nobody can tell stops nothing, and both have a line", () => {
  const around = aroundOf(
    [
      practiceOwn("allergy:Made-up latex", "Ja|Nein", "", "Ja"),
      box("allergiesNone", "X", { ValueLabel: "No allergies" }),
    ],
    { Allergies: [allergy(1, "Made-up pills")] },
  );
  expect(short(around)).toEqual([
    ["Made-up pills", "Make inactive", false],
    ["Made-up latex", "Add", false],
    ["No allergies", "", false],
  ]);
});

test("what the server can't tell for certain waits here too, and what it says waits has a line", () => {
  const sure = practiceOwn("allergy:Made-up latex", "Yes|No", "Y|N", "Y", { EFormFieldNum: 900 });
  const waits = { Allergies: [{ EFormFieldNum: 900, Reason: "by_hand", Name: "Made-up latex" }] };
  expect(short(aroundOf([sure], {}, { waits }))).toEqual([["Made-up latex", "Add", false]]);
  // A question that isn't set to import by itself waits for that alone: its answer is clear.
  expect(short(aroundOf([{ ...sure, AutoImport: false }], {}, { waits }))).toEqual([["Made-up latex", "Add", true]]);
  const other = { Problems: [{ EFormFieldNum: 901, Reason: "by_hand", Name: "Made-up gout" }] };
  const lines = rowsOfEForm(aroundOf([], {}, { waits: other }));
  expect(lines).toMatchObject([{ section: "Problems", name: "Made-up gout", isWaiting: true, kind: "shown" }]);
  expect(leftOutIn(lines, {})).toHaveLength(1);
});

/** Every reason of the specification (PatientFormWait and HealthWaiting), and one that this page doesn't know. */
const reasons = [
  ..."would_overwrite differs belongs_together would_make_inactive none_while_active none_and_named newer_in_chart".split(
    " ",
  ),
  ..."not_on_form other not_in_list almost_in_list email_on_other_chart unreadable insurance_incomplete".split(" "),
  ..."insurance_gone medication by_hand not_yet a_reason_of_tomorrow".split(" "),
];
const sections = ["Allergies", "Problems", "Medications"] as const;
test.each(reasons.flatMap((reason) => sections.map((section) => [reason, section] as const)))(
  "what waits as %s has a line among the %s, and is named before the form is closed",
  (Reason, section) => {
    const waits = { [section]: [{ EFormFieldNum: 999, Reason, Name: "Made-up thing" }] };
    // Nothing else of the form speaks of it.
    const alone = rowsOfEForm(aroundOf([], {}, { waits }));
    expect(alone.map((row) => [row.section, row.name])).toEqual([[section, "Made-up thing"]]);
    expect(leftOutIn(alone, {})).toHaveLength(1);
    // Without a name too.
    const unnamed = rowsOfEForm(aroundOf([], {}, { waits: { [section]: [{ EFormFieldNum: 999, Reason }] } }));
    expect(leftOutIn(unnamed, {}).map(({ name }) => name)).toEqual(["An answer"]);
    // The chart has it, and the form's own answers would do nothing with it.
    const entry = { DateTStamp: before, IsActive: true };
    const chart = {
      Allergies: [allergy(5, "Made-up thing")],
      Problems: [{ DiseaseNum: 5, DiseaseDefNum: 1, Description: "Made-up thing", PatNote: "", ...entry }] as never,
      Medications: [medication(5, "Made-up thing")],
    };
    const given = [
      text("allergiesOther", "Made-up thing"),
      text("problemsOther", "Made-up thing"),
      field("MedicationList", "", '[{"MedName":"Made-up thing","StrengthFreq":""}]', { ValueLabel: "{}" }),
    ];
    const there = aroundOf(given, chart, { waits });
    expect(leftOutIn(rowsOfEForm(there), {}).map((row) => [row.section, row.name])).toEqual([
      [section, "Made-up thing"],
    ]);
  },
);
