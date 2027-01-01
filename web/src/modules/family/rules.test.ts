// SPDX-License-Identifier: AGPL-3.0-or-later
// The cases of docs/pages/family.md, part 8, that are about reading. Today is 2027-03-10.
import { expect, test } from "vitest";
import type { Schemas } from "../../api/types";
import { benefitRows } from "./benefits";
import { partsFor } from "./data";
import { insuranceTable } from "./insurance-rows";
import { piecesOf } from "./links";
import { memberRows } from "./members";
import { patientRows, referralRows } from "./patient-rows";
import { recallNotes } from "./recalls";
import { superFamilyRows } from "./super-family";
import { familyOf, listsOf, person } from "./testing";
import { age, nameLF } from "./words";

const today = "2027-03-10";
type Answer = Schemas["FamilyModule"];
type Given = Parameters<typeof listsOf>[0];

/** The rows of Patient Information as "label: value". */
const info = (given: Given, answer: Answer) => {
  const patient = answer.Family.Members.find((one) => one.PatNum === answer.PatNum) ?? {};
  return patientRows(answer, patient, listsOf(given));
};
const words = (rows: readonly { label: string; value: string }[]) => rows.map((row) => `${row.label}: ${row.value}`);
const showing = (...names: string[]) =>
  names.map(
    (InternalName, ItemOrder) =>
      ({ InternalName, ItemOrder, Category: "PatientInformation", Description: "" }) as const,
  );

test("members in the order of the answer, the guarantor bold; who was merged only when opened itself (1, 2)", () => {
  const answer = familyOf();
  expect(memberRows(answer, listsOf(), today).map((row) => [row.name, row.isGuarantor, row.isShown])).toEqual([
    ["Sample, Anna", true, true],
    ["Sample, Ben", false, false],
    ["Sample, Carla", false, false],
  ]);
  const merged = familyOf({
    MemberFacts: [912, 913, 914].map((PatNum) => ({ PatNum, AgeYears: 9, AgeMonths: 0, IsMerged: PatNum === 913 })),
  });
  expect(memberRows(merged, listsOf(), today).map((row) => row.PatNum)).toEqual([912, 914]);
  expect(memberRows({ ...merged, PatNum: 913 }, listsOf(), today).map((row) => row.PatNum)).toEqual([912, 913, 914]);
});

test("a deleted member isn't in the list", () => {
  const answer = familyOf({}, [person(912, "Anna"), person(913, "Ben", { PatStatus: "Deleted" })]);
  expect(memberRows(answer, listsOf(), today).map((row) => row.PatNum)).toEqual([912]);
});

test("recall due: the earlier of prophy and perio, and only what is before today is overdue (3, 42)", () => {
  const given = { prefs: { RecallTypeSpecialProphy: "1", RecallTypeSpecialPerio: "3" } };
  const due = (...recalls: Schemas["Recall"][]) => {
    const row = memberRows(familyOf({ Recalls: recalls }), listsOf(given), today)[0];
    return [row?.recall, row?.isOverdue];
  };
  expect(due({ PatNum: 912, RecallTypeNum: 1, DateDue: "2027-03-09" })).toEqual(["2027-03-09", true]);
  expect(due({ PatNum: 912, RecallTypeNum: 1, DateDue: "2027-03-10" })).toEqual(["2027-03-10", false]);
  expect(
    due(
      { PatNum: 912, RecallTypeNum: 1, DateDue: "2027-05-01" },
      { PatNum: 912, RecallTypeNum: 3, DateDue: "2027-04-01" },
      { PatNum: 912, RecallTypeNum: 2, DateDue: "2027-01-01" },
      { PatNum: 913, RecallTypeNum: 1, DateDue: "2027-01-01" },
    ),
  ).toEqual(["2027-04-01", false]);
});

test("the notes of a recall, in their order (4)", () => {
  const lists = listsOf({ Defs: [{ DefNum: 51, ItemName: "Left Message" }] });
  const recall: Schemas["Recall"] = {
    IsDisabled: true,
    DatePrevious: "2026-09-10",
    RecallInterval: { Months: 6, Days: 1 },
    RecallStatus: 51,
    Note: "Prefers mornings",
  };
  const after = ", Left Message, Prefers mornings";
  expect(recallNotes(recall, lists)).toBe(`Disabled. Previous: 09/10/2026. (Due): 03/11/2027${after}`);
  expect(recallNotes({ ...recall, RecallInterval: {} }, lists)).toBe(`Disabled. Previous: 09/10/2026${after}`);
  expect(recallNotes({ ...recall, DatePrevious: "1801-01-01", RecallInterval: {} }, lists)).toContain("01/01/1801");
  expect(recallNotes({ ...recall, DatePrevious: "1800-12-31" }, lists)).toBe(`Disabled${after}`);
  expect(
    recallNotes(
      { TimePatternOverride: "/XX/", DisableUntilDate: "2027-06-01", DisableUntilBalance: 12.5, Note: "a" },
      lists,
    ),
  ).toBe("Time Pattern Override: /XX/, Disabled until 06/01/2027, Disabled until balance $12.50, a");
});

test("a birth date that is kept back shows as masked, with the age; the number as the API masks it (5, 6)", () => {
  const answer = familyOf({}, [person(912, "Anna", { SSN: "xxxxx0001" })]);
  const rows = info({ DisplayFields: showing("Birthdate", "Age", "SS#") }, answer);
  expect(words(rows).slice(1)).toEqual(["Birthdate: xx/xx/xxxx", "Age: 46", "SS#: xxx-xx-0001"]);
  expect(rows.map((row) => row.kind).slice(1)).toEqual(["birthdate", "plain", "ssn"]);
});

test("ages, and the red row of somebody who died (8)", () => {
  expect(age({ AgeYears: 7, AgeMonths: 3 })).toBe("7y 3m");
  expect(age({ AgeYears: 18, AgeMonths: 2 })).toBe("18");
  const [, status] = info(
    { DisplayFields: showing("Status") },
    familyOf({}, [person(912, "Anna", { PatStatus: "Deceased" })]),
  );
  expect(status?.look?.isAlert).toBe(true);
});

test("the preferred way to reach somebody is bold (9)", () => {
  const bold = (PreferContactMethod: Schemas["ContactMethod"]) =>
    info(
      { DisplayFields: showing("Hm Phone", "Wk Phone", "Wireless Ph", "E-mail", "Contact Method") },
      familyOf({}, [person(912, "Anna", { PreferContactMethod, WirelessPhone: "(503)555-0101" })]),
    )
      .filter((row) => row.look?.isBold)
      .map((row) => row.label)
      .slice(1);
  expect(bold("None")).toEqual(["Hm Phone"]);
  expect(bold("WirelessPh")).toEqual(["Wireless Ph"]);
  expect(bold("Email")).toEqual(["E-mail"]);
  expect(bold("DoNotCall")).toEqual(["Contact Method"]);
});

test("the usual fields, then the practice's own without Chart Num and with one that nobody knows (10)", () => {
  const usual = info({}, familyOf()).map((row) => row.label);
  expect(usual.slice(0, 4)).toEqual(["Patient Num", "Last", "First", "Middle"]);
  expect(usual).not.toContain("Referrals");
  expect(words(info({ DisplayFields: showing("Chart Num", "Shoe Size", "Last") }, familyOf()))).toEqual([
    "Patient Num: 912",
    "Shoe Size: ",
    "Last: Sample",
  ]);
});

test("each referral source once for each kind; none (11, 12)", () => {
  const lists = listsOf({
    Referrals: [
      { ReferralNum: 1, LName: "Model", FName: "Mona", MName: "M", Title: "DMD", Telephone: "5035550110" },
      { ReferralNum: 2, LName: "Other", FName: "" },
    ],
  });
  const RefAttaches: Schemas["RefAttach"][] = [
    { RefAttachNum: 1, ReferralNum: 1, RefType: "RefTo", Note: "For a crown" },
    { RefAttachNum: 2, ReferralNum: 1, RefType: "RefFrom" },
    { RefAttachNum: 3, ReferralNum: 1, RefType: "RefFrom" },
    { RefAttachNum: 4, ReferralNum: 2, RefType: "RefFrom", Note: "Saw the sign" },
  ];
  expect(words(referralRows(familyOf({ RefAttaches }), lists))).toEqual([
    "Referred From: Model, Mona M, DMD\n(503)555-0110",
    "Referred From: Other: Saw the sign",
    "Referred To: Model, Mona M, DMD\n(503)555-0110\nNote: For a crown",
  ]);
  expect(words(referralRows(familyOf(), lists))).toEqual(["Referrals: None"]);
});

test("patient fields: a checkbox, one that is hidden here, and what was renamed or hidden (13, 14, 43)", () => {
  const given = (DisplayRenamedPatFields: string): Given => ({
    prefs: { DisplayRenamedPatFields },
    DisplayFields: showing("PatFields"),
    PatFieldDefs: [
      { PatFieldDefNum: 2, FieldName: "No", FieldType: "Checkbox", ItemOrder: 1 },
      { PatFieldDefNum: 1, FieldName: "Yes", FieldType: "Checkbox", ItemOrder: 0 },
      { PatFieldDefNum: 3, FieldName: "Deposit", FieldType: "Currency", ItemOrder: 2 },
      { PatFieldDefNum: 4, FieldName: "Not here", FieldType: "Text", ItemOrder: 3 },
      { PatFieldDefNum: 5, FieldName: "Hidden", FieldType: "Text", ItemOrder: 4, IsHidden: true },
    ],
    FieldDefLinks: [{ FieldDefNum: 4, FieldDefType: "Patient", FieldLocation: "Family" }],
  });
  const PatFields = ["Yes", "No", "Deposit", "Not here", "Hidden", "Gone"].map((FieldName, PatFieldNum) => ({
    PatFieldNum,
    FieldName,
    FieldValue: { Yes: "1", No: "0", Deposit: "12.5" }[FieldName] ?? "text",
  }));
  const usual = ["Yes: X", "No: ", "Deposit: $12.50"];
  const rows = info(given("1"), familyOf({ PatFields }));
  expect(words(rows).slice(1)).toEqual([...usual, "Hidden: text", "Gone: text"]);
  expect(rows.at(-1)?.look?.isOld).toBe(true);
  expect(words(info(given("0"), familyOf({ PatFields }))).slice(1)).toEqual(usual);
});

// ---- Insurance ----

const plan = (number: number, InsPlan: Partial<Schemas["InsPlan"]> = {}) => ({
  PatPlan: { PatPlanNum: number, Ordinal: number, Relationship: "Self" as const },
  InsSub: { InsSubNum: number, Subscriber: 912, SubscriberID: `MADEUP${number}` },
  InsPlan: { PlanNum: number, PlanType: "", ...InsPlan },
  Carrier: { CarrierName: "Example Dental" },
});
const covered = (...Items: ReturnType<typeof plan>[]) => ({ Insurance: [{ PatNum: 912, Items }] });
const limit: Schemas["Benefit"] = {
  PlanNum: 1,
  BenefitType: "Limitations",
  TimePeriod: "CalendarYear",
  CoverageLevel: "Individual",
  QuantityQualifier: "None",
  Percent: -1,
  MonetaryAmt: -1,
};
const coverage = listsOf({
  CovCats: [
    { CovCatNum: 1, Description: "Diagnostic", CovOrder: 1, EbenefitCat: "Diagnostic" },
    { CovCatNum: 2, Description: "Ortho", CovOrder: 2, EbenefitCat: "Orthodontics" },
  ],
  CodeGroups: [
    { CodeGroupNum: 1, GroupName: "Exam", ItemOrder: 0 },
    { CodeGroupNum: 2, GroupName: "Scaling", ItemOrder: 1, ShowInHistory: true, IsPerioFourQuads: true },
  ],
  ProcedureCodes: [{ CodeNum: 1, ProcCode: "EX001", AbbrDesc: "TstCrn" }],
});
const benefits = (...all: Schemas["Benefit"][]) =>
  benefitRows(
    all.map((one) => ({ ...limit, ...one })),
    [
      { PatPlanNum: 1, PlanNum: 1 },
      { PatPlanNum: 2, PlanNum: 2 },
    ],
    coverage,
  ).map(({ label, values }) => [label, ...values]);

test("plans by their order, medical ones apart; what only the second has leaves the others blank (15)", () => {
  const { columns, rows } = insuranceTable(
    familyOf({
      ...covered(plan(3, { IsMedical: true }), plan(2), plan(1)),
      Benefits: [{ ...limit, PlanNum: 2, MonetaryAmt: 1000 }],
    }),
    coverage,
    today,
  );
  expect(columns.map((column) => column.head)).toEqual(["Primary", "Secondary", "Medical"]);
  expect(rows.find((row) => row.label === "Annual Max")?.values).toEqual({
    "plan 1": "",
    "plan 2": "$1,000",
    "plan 3": "",
  });
});

test("the limit of one category never reads as that of the whole year (41)", () => {
  expect(benefits({ MonetaryAmt: 1500 }, { CovCatNum: 1, MonetaryAmt: 500 })).toEqual([
    ["Annual Max", "$1,500", ""],
    ["Annual Max", "$500 Diagnostic", ""],
  ]);
  expect(benefits({ CodeNum: 1, MonetaryAmt: 300 }, { CodeGroupNum: 1, MonetaryAmt: 200 })).toEqual([
    ["Annual Max", "$300 EX001-TstCrn", ""],
    ["Annual Max", "$200 Exam", ""],
  ]);
});

test("the words of each kind of benefit", () => {
  const none = { CoverageLevel: "None" } as const;
  const one = (benefit: Schemas["Benefit"]) => benefits(benefit)[0]?.slice(0, 2);
  expect(one({ CovCatNum: 2, MonetaryAmt: 2000, TimePeriod: "Lifetime" })).toEqual(["Ortho Max", "$2,000 Ortho"]);
  expect(one({ BenefitType: "CoInsurance", CovCatNum: 1, Percent: 80 })).toEqual(["Diagnostic %", "80%"]);
  expect(one({ BenefitType: "Deductible", MonetaryAmt: 50, CoverageLevel: "Family" })).toEqual([
    "Fam Deductible",
    "$50",
  ]);
  expect(one({ PlanNum: null, PatPlanNum: 1, BenefitType: "CoInsurance", CovCatNum: 1, Percent: 0 })).toEqual([
    "(pat) Diagnostic %",
    "0%",
  ]);
  expect(one({ ...none, CodeGroupNum: 1, QuantityQualifier: "AgeLimit", Quantity: 18, TimePeriod: "None" })).toEqual([
    "Exam age limit",
    "18 years old",
  ]);
  const frequency = (
    QuantityQualifier: Schemas["BenefitQuantity"],
    TimePeriod: Schemas["BenefitTimePeriod"],
    Quantity: number,
  ) => one({ ...none, CodeGroupNum: 1, QuantityQualifier, TimePeriod, Quantity });
  expect(frequency("NumberOfServices", "CalendarYear", 2)).toEqual(["Exam frequency", "Exam 2 times per CalendarYear"]);
  expect(frequency("NumberOfServices", "NumberInLast12Months", 2)?.[1]).toBe("Exam 2 times in the last 12 months");
  expect(frequency("Months", "None", 6)?.[1]).toBe("Exam Every 6 months");
  expect(frequency("Years", "None", 2)?.[1]).toBe("Exam Every 2 years");
  expect(
    one({ BenefitType: "WaitingPeriod", CovCatNum: 1, QuantityQualifier: "Months", Quantity: 6, TimePeriod: "None" }),
  ).toEqual(["WaitingPeriod", "Diagnostic Wait 6 Months"]);
  expect(one({ BenefitType: "Exclusions", CodeNum: 1 })).toEqual(["Exclusions", "EX001-TstCrn"]);
});

test("the same kind shares a row, a service year with a calendar year; a second one of a plan gets its own", () => {
  expect(
    benefits(
      { MonetaryAmt: 1500 },
      { PlanNum: 2, MonetaryAmt: 1000, TimePeriod: "ServiceYear" },
      { MonetaryAmt: 900, TimePeriod: "ServiceYear" },
    ),
  ).toEqual([
    ["Annual Max", "$1,500", "$1,000"],
    ["Annual Max", "$900", ""],
  ]);
});

test("four quadrants of the history (16)", () => {
  const InsHistory = [{ PatPlanNum: 1, CodeGroupNum: 2, Quadrant: "UR" as const, Dates: ["2026-05-01", "2025-04-01"] }];
  const { rows } = insuranceTable(familyOf({ ...covered(plan(1)), InsHistory }), coverage, today);
  expect(rows.slice(-4).map((row) => [row.label, row.values["plan 1"]])).toEqual([
    ["Scaling UL", "No History"],
    ["Scaling UR", "05/01/2026, 04/01/2025"],
    ["Scaling LL", "No History"],
    ["Scaling LR", "No History"],
  ]);
});

test("pending insurance without any coverage (17)", () => {
  const InsPendings = [
    { InsPendingNum: 7, PatNumSubscriber: 912, Ordinal: 1, CarrierName: "Trial", Phone: "555-0120" },
  ];
  const { columns, rows } = insuranceTable(familyOf({ InsPendings }), coverage, today);
  expect(columns.map(({ head, kind }) => [head, kind])).toEqual([["Pending Ins (1)", "pending"]]);
  expect(rows.map((row) => row.label)).toEqual([
    "Subscriber",
    "Subscriber ID",
    "Rel'ship to Sub",
    "Employer",
    "Carrier",
    "Group Name",
    "Group Number",
  ]);
  expect(rows[0]?.values["pending 7"]).toBe("Anna Sample");
  expect(rows[4]?.values["pending 7"]).toBe("Trial  555-0120");
});

test("a discount plan that has ended, without and with a yearly maximum (18)", () => {
  const table = (AnnualMax: number) =>
    insuranceTable(
      familyOf({
        DiscountPlanSub: { DateTerm: "2027-03-09" },
        DiscountPlan: { Description: "Invented Savings", AnnualMax, ExamFreqLimit: 0, PAFreqLimit: -1 },
      }),
      coverage,
      today,
    );
  const row = (label: string, max = -1) => table(max).rows.find((one) => one.label === label);
  expect(table(-1).title).toBe("Discount Plan");
  expect(row("Date Term")?.look).toEqual({ isAlert: true });
  expect(row("Annual Max")?.values).toEqual({ discount: "" });
  expect(row("Annual Max", 1500)?.values).toEqual({ discount: "1500" });
  expect(row("Exam Frequency")?.values).toEqual({ discount: "0" });
  expect(row("PA Frequency")).toBeUndefined();
});

test("what the practice doesn't show isn't asked for (20)", () => {
  expect(partsFor(listsOf())).toEqual(expect.arrayContaining(["InsHistory", "InsPendings"]));
  const parts = partsFor(listsOf({ prefs: { EasyHideInsurance: "1", AtoZfolderUsed: "0" } }));
  for (const part of ["InsHistory", "InsPendings", "Picture", "SuperFamily", "Clones", "Guardians"])
    expect(parts).not.toContain(part);
});

test("a super family: the head, the others by name, who is inactive last; only the members' names are cut (21)", () => {
  const long = "Averyveryveryveryveryveryverylongname";
  const member = (PatNum: number, LName: string, more = {}) => ({
    PatNum,
    LName,
    FName: "Anna",
    MiddleI: "",
    Preferred: "",
    Guarantor: PatNum,
    PatStatus: "Patient" as const,
    HasSuperBilling: false,
    IsMerged: false,
    PatFields: [{ FieldName: "Newsletter", FieldValue: PatNum === 912 ? "1" : "0" }],
    ...more,
  });
  const answer = familyOf({
    Family: { Guarantor: 912, SuperFamily: 912, Members: [person(912, "Anna")] },
    SuperFamilyMembers: [
      member(916, "Draft", { PatStatus: "Inactive" }),
      member(917, `${long}guarantor`),
      member(918, "Trial"),
      member(919, "Muster", { PatStatus: "Deceased" }),
      member(912, "Sample"),
      member(920, `${long}member`, { Guarantor: 918 }),
      member(921, "Gone", { Guarantor: 918, IsMerged: true }),
    ],
  });
  const rows = superFamilyRows(
    answer,
    listsOf({
      prefs: { SuperFamSortStrategy: "0" },
      PatFieldDefs: [{ FieldName: "Newsletter", FieldType: "Checkbox" }],
    }),
  );
  expect(rows.map((row) => row.name)).toEqual([
    "Sample, Anna",
    `${long}guarantor, Anna`,
    "Muster, Anna",
    "Trial, Anna",
    "Draft, Anna",
  ]);
  const [other = ""] = rows[3]?.others ?? [];
  expect(rows[3]?.others).toHaveLength(1);
  expect([other.length, other.endsWith("...")]).toEqual([40, true]);
  expect([rows[0]?.fields, rows[1]?.fields]).toEqual([{ Newsletter: "X" }, { Newsletter: "" }]);
  expect(superFamilyRows(familyOf(), listsOf())).toEqual([]);
});

test("names", () => {
  expect(nameLF({ LName: "Sample", FName: "Anna", MiddleI: "B", Preferred: "Annie" })).toBe("Sample, 'Annie' Anna B");
});

test("what a note leads to", () => {
  const text = "See www.example.com, PatNum:913 and TaskNum:4; C:\\made\\up.pdf, mail anna@example.com";
  const pieces = piecesOf(text);
  expect(pieces.filter((one) => typeof one !== "string")).toEqual([
    { kind: "web", text: "www.example.com", address: "http://www.example.com" },
    { kind: "patient", text: "PatNum:913", number: 913 },
    { kind: "task", text: "TaskNum:4", number: 4 },
    { kind: "path", text: "C:\\made\\up.pdf" },
  ]);
  // Nothing gets lost between them.
  expect(pieces.map((one) => (typeof one === "string" ? one : one.text)).join("")).toBe(text);
  expect(piecesOf("Nothing here. It was 3.50 and letter.pdf")).toEqual(["Nothing here. It was 3.50 and letter.pdf"]);
  expect(piecesOf("(https://example.com/a)")).toHaveLength(3);
});
