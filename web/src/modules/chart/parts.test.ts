// SPDX-License-Identifier: AGPL-3.0-or-later
// Patient Info, planned appointments, treatment plans and columns. Expected from FillPtInfo, MakePlannedApt, SchedulingReleaseLogic,
// FillGridTpProcs and DisplayFields of the Windows app.
import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import type { Schemas } from "../../api/types";
import { columnsOf, columnsOffered } from "./columns";
import { type Fact, factsOf, fieldsOf, partsOf, showAge, summaryOf } from "./info";
import { countPlanned, type Planned, plannedLines, releaseOf } from "./planned/planned";
import { currentPlans, type PlanLine, planLines, prioritiesBody, withLabFees } from "./plans";
import type { Chart } from "./rows";
import { codes, linesOf, makeChart, makeLists, PatNum, placeColor, procedure, today } from "./testing";

const field = (InternalName: string, more = {}) => ({
  InternalName,
  Description: "",
  ItemOrder: 0,
  ColumnWidth: 0,
  Category: "ChartPatientInformation",
  ChartViewNum: null,
  ...more,
});
const facts = (name: string, chart: Partial<Chart> = {}, patient = {}, lists = {}) =>
  factsOf(makeChart(chart, patient), makeLists({ DisplayFields: [field(name)], ...lists }), today).map(
    ({ name: one, value }) => [one, value],
  );

test("patient info: the simple fields", () => {
  expect(facts("Age")).toEqual([["Age", "41"]]);
  expect(showAge(17, 3)).toBe("17y 3m");
  expect(showAge(null, null)).toBe("");
  expect(facts("Date First Visit")).toEqual([["Date First Visit", "??"]]);
  expect(facts("Date First Visit", {}, { DateFirstVisit: today })).toEqual([["Date First Visit", "NEW PAT"]]);
  expect(facts("Date First Visit", {}, { DateFirstVisit: "2020-02-03" })).toEqual([["Date First Visit", "02/03/2020"]]);
  expect(facts("Prov. (Pri, Sec)", {}, { PriProv: 1 })).toEqual([["Prov. (Pri, Sec)", "DOC1, None"]]);
  expect(facts("Birthdate")).toEqual([["Birthdate", "xx/xx/xxxx"]]);
  expect(facts("Birthdate", {}, { Birthdate: "1985-03-09" })).toEqual([["Birthdate", "03/09/1985"]]);
  expect(facts("Premedicate")).toEqual([]);
  expect(facts("Premedicate", {}, { Premed: true })).toEqual([["", "Premedicate"]]);
  expect(facts("Super Head")).toEqual([]);
  expect(facts("Admit Date", {}, {}, { prefs: { EasyHideHospitals: "1" } })).toEqual([]);
  expect(facts("Patient Portal")).toEqual([]);
});

const plan = (Ordinal: number, CarrierName: string, IsMedical = false, IsPending = false) => ({
  PatPlan: { Ordinal, IsPending },
  InsSub: {},
  InsPlan: { IsMedical } as Schemas["InsPlan"],
  Carrier: { CarrierName } as Schemas["Carrier"],
});

test("first and second insurance are those of the dental plans", () => {
  const Items = [plan(3, "Second", false, true), plan(1, "Medical", true), plan(2, "First")];
  const Insurance = [{ PatNum, Items }] as unknown as NonNullable<Chart["Insurance"]>;
  expect(facts("Pri Ins", { Insurance })).toEqual([["Pri Ins", "First"]]);
  expect(facts("Sec Ins", { Insurance })).toEqual([["Sec Ins", "Second (pending)"]]);
  expect(facts("Pri Ins")).toEqual([["Pri Ins", ""]]);
});

test("the medical lists: a heading with each entry below it, or none", () => {
  expect(facts("Allergies")).toEqual([["Allergies", "none"]]);
  const Allergies = [
    { AllergyNum: 1, AllergyDefNum: 1, Description: "Pollen", Reaction: "Sneezing" },
    { AllergyNum: 2, AllergyDefNum: 9, Description: null, Reaction: "" },
  ];
  expect(facts("Allergies", { Allergies })).toEqual([
    ["Allergies", ""],
    ["Pollen", "Sneezing"],
    ["MISSING ALLERGY", ""],
  ]);
  const medication = (MedicationNum: number | null, DateStop: string | null = null) => ({
    MedicationPatNum: 1,
    MedicationNum,
    PatNote: "daily",
    MedDescript: "Typed",
    DateStop,
  });
  const Medications = [
    { MedicationNum: 1, MedName: "Brand", GenericNum: 2, Notes: "" },
    { MedicationNum: 2, MedName: "Generic", GenericNum: 2, Notes: "with food" },
  ];
  const all = [medication(1), medication(2, "2027-01-11"), medication(null, today), medication(7)];
  expect(facts("Medications", { Medications: all }, {}, { Medications })).toEqual([
    ["Medications", ""],
    ["Brand(Generic)", "daily(with food)"],
    ["Typed", "daily"],
    ["UNKNOWN", "daily"],
  ]);
});

test("the practice's own fields, and only what shows is asked for", () => {
  const PatFieldDefs = ["Color", "Locker", "Fee"].map((FieldName, index) => ({
    PatFieldDefNum: index + 1,
    FieldName,
    FieldType: index === 2 ? "Currency" : "Text",
    ItemOrder: index,
    IsHidden: false,
  }));
  const FieldDefLinks = [{ FieldDefNum: 2, FieldDefType: "Patient", FieldLocation: "Chart" }];
  const PatFields = [{ FieldName: "Fee", FieldValue: "12.5" }];
  expect(facts("PatFields", { PatFields }, {}, { PatFieldDefs, FieldDefLinks })).toEqual([
    ["Color", ""],
    ["Fee", "$12.50"],
  ]);
  const fixed = ["ProgressNotes", "ToothChart", "PlannedAppts", "Appointments", "Ortho", "PatientNote", "Buttons"];
  expect(partsOf(makeLists({ DisplayFields: [field("Age"), field("Tobacco Use"), field("Problems")] }))).toEqual([
    ...fixed,
    "Problems",
  ]);
  expect(partsOf(makeLists({ prefs: { EasyHideClinical: "1" } }))).toEqual(fixed);
  expect(fieldsOf(makeLists())).toHaveLength(20);
});

const planned = (AptNum: number, more: Partial<Planned> = {}): Planned => ({
  AptNum,
  ItemOrder: AptNum,
  Pattern: "XXXXXX",
  Note: "",
  ProcDescript: "Crown",
  Procs: [{ ProcNum: AptNum, ProcStatus: "TP" }],
  ...more,
});
const from = (AptStatus: Schemas["ApptStatus"], AptDateTime: string | null) => ({
  Scheduled: { AptNum: 9, AptStatus, AptDateTime },
});

test("planned appointments: their words, their colors, and those that are over", () => {
  const all = [
    planned(1),
    planned(2, from("Scheduled", `${today}T09:00:00`)),
    planned(3, from("Scheduled", "2027-03-01T09:00:00")),
    planned(4, from("Broken", "2026-03-01T09:00:00")),
    planned(5, from("UnschedList", null)),
    planned(6, from("Complete", "2026-03-01T09:00:00")),
    planned(7, { Procs: [{ ProcNum: 1, ProcStatus: "C" }] }),
    planned(8, {
      Procs: [
        { ProcNum: 1, ProcStatus: "C" },
        { ProcNum: 2, ProcStatus: "TP" },
      ],
    }),
  ];
  const lines = plannedLines(all, true, makeLists(), today);
  expect(lines.map((line) => line.procedures)).toEqual([
    "Crown",
    "(Today's) Crown",
    "Crown",
    "Crown",
    "Crown",
    "(Completed) Crown",
    "(Completed) Crown",
    "(Some Procs Complete) Crown",
  ]);
  expect(lines.map((line) => line.scheduled)).toEqual([
    "",
    "01/12/2027",
    "03/01/2027",
    "Broken",
    "Unsched",
    "03/01/2026",
    "",
    "",
  ]);
  expect(lines.map((line) => line.ground)).toEqual(
    [null, 9, 13, 15, 15, 11, null, null].map((place) => (place === null ? undefined : placeColor(place))),
  );
  expect(lines[1]?.ink).toBe(placeColor(8));
  expect(lines[0]?.minutes).toBe(30);
  expect(countPlanned(all)).toBe(6);
  const open = plannedLines(all, false, makeLists(), today);
  expect(open.map((line) => [line.place, line.planned.AptNum])).toEqual([
    [1, 1],
    [2, 2],
    [3, 3],
    [4, 4],
    [5, 5],
    [6, 8],
  ]);
});

test("what a patient may book alone, in one line", () => {
  const release = (State: string, more = {}) =>
    releaseOf({
      ReleaseNum: 1,
      State,
      Mode: "SelfSchedule",
      WaitingFor: [],
      DateLatest: "2027-03-01",
      ...more,
    } as Planned["Release"]);
  expect(release("Open")).toBe("Online until 03/01/2027");
  expect(release("Open", { Mode: "StaffSchedule", Urgency: "Asap" })).toBe("Staff - ASAP");
  expect(release("Waiting", { WaitingFor: ["PriorVisit", "Signature", "SavedPlan"] })).toBe(
    "Waiting for a saved plan, signature and prior visit",
  );
  expect(release("Waiting")).toBe("Waiting for signature");
  expect(release("Exhausted", { RuleName: "Crowns" })).toBe("Auto: Crowns, options all taken");
  expect(release("Booked", { BookedAptDateTime: "2027-02-01T09:00:00" })).toBe("Booked 02/01/2027");
  expect(releaseOf(undefined)).toBe("");
});

test("treatment plans: the active one first, its procedures by priority, tooth and day", () => {
  const at = (ToothNum: string, more = {}) => procedure(codes.crown, "TP", { ToothNum, ...more });
  const [a, b, c] = [at("14"), at("3"), at("2")];
  const fee = at("14", { ProcNumLab: a.ObjectNum });
  const rows = (...given: [ReturnType<typeof at>, number | null][]) =>
    given.map(([row, Priority]) => ({ ProcNum: row.ObjectNum, Priority }));
  const TreatPlans = [
    { TreatPlanNum: 1, TPStatus: "Inactive" as const, Heading: "Other", Note: "", Rows: rows([c, null]) },
    { TreatPlanNum: 2, TPStatus: "Saved" as const, Heading: "Signed", Note: "", Rows: [] },
    {
      TreatPlanNum: 3,
      TPStatus: "Active" as const,
      Heading: "Active",
      Note: "",
      Rows: rows([c, null], [fee, 401], [a, 401], [b, 401]),
    },
  ];
  const plans = currentPlans(makeChart({ TreatPlans }));
  expect(plans.map((one) => one.Heading)).toEqual(["Active", "Other"]);
  const lines = linesOf([a, b, c, fee]);
  const teeth = (count: number) =>
    planLines(plans.slice(0, count), lines, makeLists()).map((line) => line.heading ?? line.tooth);
  expect(teeth(1)).toEqual(["3", "14", "14", "2"]);
  expect(teeth(2)).toEqual(["Active", "3", "14", "14", "2", "Other", "2"]);
});

test("a row of today says so in a word, and its date stays what is copied and printed", () => {
  const [date] = columnsOf(undefined, makeLists(), false, "2027-01-12");
  const shownOn = (day: string) => {
    const line = { day } as Parameters<NonNullable<typeof date>["text"]>[0];
    return [renderToStaticMarkup(date?.show?.(line)), date?.hint?.(line), date?.text(line)];
  };
  expect(shownOn("2027-01-12")).toEqual(["<strong>Today</strong>", "01/12/2027", "01/12/2027"]);
  expect(shownOn("2027-01-11")).toEqual(["01/11/2027", undefined, "01/11/2027"]);
});

test("columns: those of the view, or the usual ones", () => {
  const usual = columnsOf(undefined, makeLists());
  expect(usual.map((column) => column.head)).toEqual([
    "Date",
    "Th",
    "Surf",
    "Dx",
    "Description",
    "Stat",
    "Prov",
    "Amount",
    "Proc Code",
    "User",
    "Signed",
  ]);
  const ofView = (InternalName: string, more = {}) =>
    field(InternalName, { Category: "None", ChartViewNum: 1, ...more });
  const DisplayFields = [
    ofView("Date", { ItemOrder: 1 }),
    ofView("Th", { ItemOrder: 0, Description: "Tooth", ColumnWidth: 50 }),
    ofView("Gone", { ItemOrder: 2 }),
    ofView("User", { ChartViewNum: 2 }),
    // As the Windows app has it, for a day without zeros and a short abbreviation.
    ofView("Prov", { ItemOrder: 3, ColumnWidth: 42 }),
  ];
  const own = columnsOf({ ChartViewNum: 1 } as Parameters<typeof columnsOf>[0], makeLists({ DisplayFields }));
  expect(own.map(({ id, head, width }) => [id, head, width])).toEqual([
    ["Th", "Tooth", 59],
    ["Date", "Date", 82],
    ["Gone", "Gone", 69],
    ["Prov", "Prov", 75],
  ]);
  const short = columnsOf(undefined, makeLists(), true).filter((column) => !column.isExtra);
  expect(short.map((column) => column.id)).toEqual(["Date", "Th", "Surf", "Description", "Stat"]);
});

test("the letters of a plan's row have the color of the priority, and white is none", () => {
  const row = procedure(codes.crown, "TP");
  const inkOf = (ItemColor: number) => {
    const Defs = [
      { DefNum: 1, Category: "TxPriorities", ItemOrder: 0, ItemName: "1", ItemValue: "", ItemColor, IsHidden: false },
    ];
    const Rows = [{ ProcNum: row.ObjectNum, Priority: 1 }];
    const plan = { TreatPlanNum: 1, TPStatus: "Active" as const, Heading: "", Note: "", Rows };
    return planLines([plan], linesOf([row]), makeLists({ Defs }))[0]?.ink;
  };
  expect(inkOf(0xaa0000)).toBe("#aa0000");
  expect(inkOf(-1)).toBeUndefined();
});

test("columns to choose from: those for clinics only where there are clinics", () => {
  const Clinics = [{ ClinicNum: 1, Abbr: "N", Description: "North", IsHidden: false }];
  const offered = (EasyNoClinics: string, more = {}) =>
    columnsOffered(makeLists({ prefs: { EasyNoClinics }, ...more }));
  expect(offered("0", { Clinics })).toEqual([...offered("1", { Clinics }), "Clinic", "ClinicDesc"]);
  expect(offered("0")).toEqual(offered("1"));
  expect(offered("1")).toContain("Attachment");
});

test("in short: whether something warns, and how much else there is; never more than is there", () => {
  const facts = (field: string, ...all: Partial<Fact>[]): Fact[] =>
    all.map((one, at) => ({ key: `${field} ${at}`, field, name: field, value: "", ...one }));
  expect(
    summaryOf([
      ...facts("Age", { value: "47" }),
      ...facts("Pri Ins", { value: "Sample PPO" }),
      ...facts("Premedicate", { name: "", value: "Premedicate", isAlert: true }),
      ...facts("Med Urgent", { value: "Sits up slowly", isAlert: true }),
      ...facts("Problems", {}, { name: "Example condition", isAlertName: true }),
      ...facts("Medications", { value: "none" }),
      ...facts("Service Notes", { value: "A long text" }),
      ...facts("Pat Restrictions", { value: "None" }),
      ...facts("Allergies", {}, { name: "Pollen", isAlertName: true }, { name: "Pills", isAlertName: true }),
    ]),
  ).toEqual({
    isWarning: true,
    rest: ["Insurance Sample PPO", "Problems 1", "Service Notes"],
  });
  expect(summaryOf(facts("Med Urgent", { value: "", isAlert: true }))).toEqual({ isWarning: false, rest: [] });
  expect(summaryOf(facts("Allergies", {}, { name: "Pollen", isAlertName: true })).isWarning).toBe(true);
});

test("a priority goes to each plan with its own procedures, and a lab fee is marked with its procedure", () => {
  const row = (TreatPlanNum: number, ProcNum: number, Priority: number | null): PlanLine => ({
    ...{ key: `${TreatPlanNum} ${ProcNum}`, priority: "", tooth: "", surfaces: "", code: "", description: "" },
    on: { TreatPlanNum, ProcNum, Priority },
  });
  const filling = procedure(codes.filling, "TP");
  const fee = procedure(codes.cleaning, "TP", { ProcNumLab: filling.ObjectNum });
  const rows = [row(1, filling.ObjectNum, 5), row(1, fee.ObjectNum, null), row(2, 90, null)];
  expect(prioritiesBody(912, rows, null)).toEqual({
    PatNum: 912,
    Priority: null,
    Plans: [{ TreatPlanNum: 1, ProcNums: [filling.ObjectNum] }],
  });
  expect(prioritiesBody(912, rows.slice(1), null)).toBeNull();
  const marked = withLabFees(new Set([`1 ${fee.ObjectNum}`]), rows, linesOf([filling, fee]));
  expect([...marked].toSorted()).toEqual([`1 ${filling.ObjectNum}`, `1 ${fee.ObjectNum}`].toSorted());
});
