// SPDX-License-Identifier: AGPL-3.0-or-later
// Made-up answers for the Family module. The people are those of people.mjs, and what is said about them here is invented as well, the codes
// too. What one saves is kept until this program ends.
//
//   912  Ines Demo with her husband, the guarantor, and their son: two plans, recalls, referrals, patient fields, payor types, a super family,
//        a clone, a picture
//   913  the son: an appointment restriction, a recall that is overdue
//   440  a discount plan that has ended; 533 insurance that waits to be taken over
//   940  archived (Front Desk may not see them), 929 deleted, 930 no answer; the user "No Rights" may not open the module
import { deflateSync } from "node:zlib";
import { inesDemo, people } from "../../../../dev/people.mjs";
import { coverages } from "../../overview/made-up/overview.mjs";
import { changeAnswers } from "./changes.mjs";
import { editAnswers, editLists } from "./edit.mjs";
import { insuranceAnswers } from "./insurance.mjs";

const now = new Date();
const plain = {
  MiddleI: "",
  Preferred: "",
  PatStatus: "Patient",
  Position: "Single",
  Gender: "Unknown",
  Address2: "",
  HmPhone: "",
  WkPhone: "",
  WirelessPhone: "",
  Email: "",
  PreferContactMethod: "None",
  BillingType: 941,
  PriProv: 91,
  SecProv: null,
  Language: "",
  SuperFamily: null,
};
const inDemos = { Guarantor: 911, SuperFamily: 911, Position: "Married" };
const inTests = { Guarantor: 655, SuperFamily: 911, Position: "Married" };

/** What these have beyond their row in people.mjs. */
const special = new Map([
  [911, { ...inDemos, Gender: "Male", WirelessPhone: "(503)555-0141" }],
  [
    912,
    {
      ...inDemos,
      MiddleI: "M",
      Gender: "Female",
      SSN: "xxxxx0000",
      WkPhone: "(503)555-0161",
      PreferContactMethod: "WirelessPh",
      AddrNote: "Call after 3 PM",
      CreditType: "A",
      SecProv: 92,
      Language: "eng",
    },
  ],
  [913, { ...inDemos, Gender: "Male", Position: "Child", PreferContactMethod: "SeeNotes" }],
  [655, { ...inTests, Gender: "Male" }],
  [533, { ...inTests, Gender: "Female" }],
  [440, { SuperFamily: 440 }],
  [821, { SuperFamily: 440 }],
]);
const hidden = { SSN: "900-00-0000" };

const ageOf = (Birthdate) => {
  if (!Birthdate) return { AgeYears: null, AgeMonths: null };
  const [year, month, date] = Birthdate.split("-").map(Number);
  const months = (now.getFullYear() - year) * 12 + now.getMonth() + 1 - month - (now.getDate() < date ? 1 : 0);
  return { AgeYears: Math.floor(months / 12), AgeMonths: months % 12 };
};

// ---- Lists ----

const argb = (color) => 0xff000000 + color;
const defs = (Category, first, names) =>
  names.map((name, at) => ({
    DefNum: first + at,
    Category,
    ItemOrder: at,
    ItemName: name,
    ItemColor: 0,
    IsHidden: false,
  }));
const colors = { 0: 0xe6f0e6, 9: 0xfadcdc, 10: 0xf2e1f5 };
const fieldDefs = [
  ["Preferred day", "PickList"],
  ["Newsletter", "Checkbox"],
  ["Member since", "Date"],
  ["Courtesy credit", "Currency"],
  ["Parking", "Text"],
];
export const lists = {
  Prefs: Object.entries({
    AtoZfolderUsed: "1",
    EasyHideDentalSchools: "1",
    EasyNoClinics: "1",
    EasyHideInsurance: "0",
    LanguageAndRegion: "en-US",
    RecallTypeSpecialProphy: "1",
    RecallTypeSpecialPerio: "3",
    ShowFeaturePatientClone: "1",
    ShowFeatureSuperfamilies: "1",
    SuperFamNewPatAddIns: "1",
    SuperFamSortStrategy: "0",
    DisplayRenamedPatFields: "1",
  }).map(([PrefName, ValueString]) => ({ PrefName, ValueString })),
  Defs: [
    ...defs("MiscColors", 901, Array(12).fill("Color")).map((row) => ({
      ...row,
      ItemColor: colors[row.ItemOrder] ? argb(colors[row.ItemOrder]) : 0,
    })),
    ...defs("BillingTypes", 941, ["Standard"]),
    ...defs("RecallUnschedStatus", 951, ["Left Message", "Mailed Postcard"]),
    ...defs("AdjTypes", 961, ["Plan Discount"]),
    ...defs("ClinicSpecialty", 971, ["General", "Orthodontics"]),
  ],
  DisplayFields: [
    { InternalName: "Name", ColumnWidth: 280 },
    { InternalName: "Stmt", ColumnWidth: 50 },
  ].map((row, ItemOrder) => ({ Description: "", ...row, ItemOrder, Category: "SuperFamilyGridCols" })),
  Providers: [
    { ProvNum: 91, Abbr: "EXAM", LName: "Example", FName: "", Suffix: "", IsHidden: false },
    { ProvNum: 92, Abbr: "MUST", LName: "Muster", FName: "R.", Suffix: "", IsHidden: false },
  ],
  FeeScheds: [
    { FeeSchedNum: 1, Description: "Sample fees", FeeSchedType: "Normal", IsHidden: false },
    { FeeSchedNum: 2, Description: "Sample copay", FeeSchedType: "FixedBenefit", IsHidden: false },
  ],
  Referrals: [
    { ReferralNum: 191, LName: "Model", FName: "Carla", MName: "", Title: "", Telephone: "", DisplayNote: "" },
    {
      ReferralNum: 192,
      LName: "Pattern",
      FName: "Dan",
      MName: "",
      Title: "DMD",
      Telephone: "5035550137",
      DisplayNote: "Closed on Fridays",
    },
  ],
  PatFieldDefs: fieldDefs.map(([FieldName, FieldType], at) => ({
    PatFieldDefNum: 91 + at,
    FieldName,
    FieldType,
    ItemOrder: at,
    IsHidden: false,
  })),
  PatFieldPickItems: ["Monday", "Wednesday", "Friday"].map((Name, ItemOrder) => ({
    PatFieldPickItemNum: 1 + ItemOrder,
    PatFieldDefNum: 91,
    Name,
    Abbreviation: "",
    ItemOrder,
    IsHidden: false,
  })),
  FieldDefLinks: [],
  RecallTypes: [
    { RecallTypeNum: 1, Description: "Prophy", DefaultInterval: { Months: 6 }, TimePattern: "", Procedures: "" },
    { RecallTypeNum: 2, Description: "X-rays", DefaultInterval: { Years: 2 }, TimePattern: "", Procedures: "" },
    { RecallTypeNum: 3, Description: "Perio", DefaultInterval: { Months: 3 }, TimePattern: "", Procedures: "" },
    {
      RecallTypeNum: 4,
      Description: "Night guard check",
      DefaultInterval: { Years: 1 },
      TimePattern: "",
      Procedures: "",
    },
  ],
  RecallTriggers: [1, 2, 3].map((one) => ({ RecallTriggerNum: one, RecallTypeNum: one, CodeNum: one })),
  CovCats: [
    { CovCatNum: 1, Description: "General", CovOrder: 0, EbenefitCat: "General" },
    { CovCatNum: 2, Description: "Diagnostic", CovOrder: 1, EbenefitCat: "Diagnostic" },
    { CovCatNum: 3, Description: "Restorative", CovOrder: 2, EbenefitCat: "Restorative" },
    { CovCatNum: 4, Description: "Ortho", CovOrder: 3, EbenefitCat: "Orthodontics" },
    { CovCatNum: 5, Description: "X-Ray", CovOrder: 4, EbenefitCat: "DiagnosticXRay" },
    { CovCatNum: 6, Description: "Preventive", CovOrder: 5, EbenefitCat: "RoutinePreventive" },
    { CovCatNum: 7, Description: "Endo", CovOrder: 6, EbenefitCat: "Endodontics" },
    { CovCatNum: 8, Description: "Perio", CovOrder: 7, EbenefitCat: "Periodontics" },
    { CovCatNum: 9, Description: "Oral Surgery", CovOrder: 8, EbenefitCat: "OralSurgery" },
    { CovCatNum: 10, Description: "Crowns", CovOrder: 9, EbenefitCat: "Crowns" },
    { CovCatNum: 11, Description: "Prosth", CovOrder: 10, EbenefitCat: "Prosthodontics" },
    { CovCatNum: 12, Description: "Maxillofacial", CovOrder: 11, EbenefitCat: "MaxillofacialProsth" },
    { CovCatNum: 13, Description: "Accident", CovOrder: 12, EbenefitCat: "Accident" },
  ],
  CodeGroups: [
    { CodeGroupNum: 1, GroupName: "Exam", ItemOrder: 0, ShowInHistory: true, IsPerioFourQuads: false },
    { CodeGroupNum: 2, GroupName: "Scaling", ItemOrder: 1, ShowInHistory: true, IsPerioFourQuads: true },
    { CodeGroupNum: 3, GroupName: "Sealant", ItemOrder: 2, ShowInHistory: false, IsPerioFourQuads: false },
  ],
  Sops: [
    { SopCode: "EX001", Description: "Private insurance" },
    { SopCode: "EX002", Description: "Self-pay" },
  ],
  Programs: [
    { ProgramNum: 1, ProgName: "", ProgDesc: "Sample Viewer", Enabled: true, Path: "C:\\made\\up.exe" },
    { ProgramNum: 2, ProgName: "", ProgDesc: "Example Portal", Enabled: true, Path: "https://example.com/p/[PatNum]" },
  ],
  ToolButItems: [
    { ToolButItemNum: 1, ProgramNum: 1, ToolBar: "FamilyModule", ButtonText: "Sample Viewer" },
    { ToolButItemNum: 2, ProgramNum: 2, ToolBar: "FamilyModule", ButtonText: "Example Portal" },
  ],
};
// ---- Insurance ----

const none = {
  PlanNum: null,
  PatPlanNum: null,
  CovCatNum: null,
  CodeNum: null,
  CodeGroupNum: null,
  Percent: -1,
  MonetaryAmt: -1,
  Quantity: 0,
  QuantityQualifier: "None",
  TimePeriod: "CalendarYear",
  CoverageLevel: "Individual",
  YearlyMaximum: "AsPlan",
};
const limit = { ...none, BenefitType: "Limitations" };
const benefits = [
  { ...limit, PlanNum: 1, MonetaryAmt: 1500 },
  { ...limit, PlanNum: 1, CovCatNum: 2, MonetaryAmt: 500 },
  { ...limit, PlanNum: 2, MonetaryAmt: 1000 },
  { ...limit, PlanNum: 1, CovCatNum: 4, MonetaryAmt: 2000, TimePeriod: "Lifetime" },
  { ...none, PlanNum: 1, BenefitType: "Deductible", MonetaryAmt: 50 },
  { ...none, PlanNum: 1, BenefitType: "Deductible", MonetaryAmt: 150, CoverageLevel: "Family" },
  { ...none, PlanNum: 1, BenefitType: "CoInsurance", CovCatNum: 2, Percent: 100, CoverageLevel: "None" },
  { ...none, PlanNum: 2, BenefitType: "CoInsurance", CovCatNum: 2, Percent: 80, CoverageLevel: "None" },
  { ...none, PlanNum: 1, BenefitType: "CoInsurance", CovCatNum: 3, Percent: 80, CoverageLevel: "None" },
  { ...none, PatPlanNum: 1, BenefitType: "CoInsurance", CovCatNum: 3, Percent: 70, CoverageLevel: "None" },
  {
    ...limit,
    PlanNum: 1,
    CodeGroupNum: 1,
    Quantity: 2,
    QuantityQualifier: "NumberOfServices",
    CoverageLevel: "None",
  },
  {
    ...limit,
    PlanNum: 2,
    CodeGroupNum: 3,
    Quantity: 18,
    QuantityQualifier: "AgeLimit",
    TimePeriod: "None",
    CoverageLevel: "None",
  },
  {
    ...none,
    PlanNum: 1,
    BenefitType: "WaitingPeriod",
    CovCatNum: 3,
    Quantity: 6,
    QuantityQualifier: "Months",
    TimePeriod: "None",
  },
].map((one, at) => ({ BenefitNum: at + 1, ...one }));

const plans = inesDemo.Insurance.map((one, at) => ({
  PatPlan: {
    PatPlanNum: at + 1,
    PatNum: 912,
    Ordinal: at + 1,
    IsPending: false,
    Relationship: one.Subscriber ? "Spouse" : "Self",
    PatID: "",
  },
  InsSub: {
    InsSubNum: at + 1,
    PlanNum: at + 1,
    Subscriber: one.Subscriber ?? 912,
    SubscriberID: one.SubscriberID ?? "SI-004418",
    SubscNote: "",
  },
  InsPlan: {
    PlanNum: at + 1,
    GroupName: one.PlanName,
    GroupNum: one.GroupNum ?? "",
    PlanType: "p",
    FeeSched: 1,
    CopayFeeSched: null,
    IsMedical: false,
    MonthRenew: 0,
    PlanNote: at === 0 ? "Ask for X-rays" : "",
  },
  Carrier: { CarrierNum: at + 1, CarrierName: one.CarrierName ?? "Test Insurance" },
  Employer: { EmployerNum: 1, EmpName: one.Employer ?? "" },
}));
const amounts = new Map(
  inesDemo.Insurance.map((one, at) => [
    at + 1,
    {
      AnnualMax: one.AnnualMax,
      InsUsed: one.Used,
      PendingInsEst: one.Pending,
      Remaining: one.AnnualMax - one.Used,
      RemainingAfterPending: one.Left,
      Deductible: coverages[912][at].Deductible,
      DeductibleRemaining: coverages[912][at].DeductibleRemaining,
      ...(at === 0 && {
        FamilyAnnualMax: null,
        FamilyDeductible: 150,
        ServiceLimits: [{ BenefitNum: 11, CovCatNum: 2, CodeNum: null, Quantity: 2, Used: 1 }],
      }),
    },
  ]),
);
/** With what was added here; who has nothing here has what Overview says. */
const summaryOf = (PatNum) => {
  const own = ownOf(PatNum)?.Insurance?.[0]?.Items ?? [];
  return {
    PatNum,
    Items:
      own.length > 0
        ? own
            .toSorted((one, other) => one.PatPlan.Ordinal - other.PatPlan.Ordinal)
            .map((one) => ({
              ...one,
              Subscriber: people.find((person) => person.PatNum === one.InsSub.Subscriber),
              IsTerminated: false,
              ...(amounts.get(one.PatPlan.PatPlanNum) ?? { AnnualMax: 1000, InsUsed: 0, RemainingAfterPending: 1000 }),
            }))
        : (coverages[PatNum] ?? []),
  };
};
const ownOf = (PatNum) => own[PatNum];

// ---- One patient ----

const recallOf = (RecallNum, PatNum, RecallTypeNum, DateDue, more) => ({
  RecallNum,
  PatNum,
  RecallTypeNum,
  DateDue,
  DatePrevious: null,
  DateScheduled: null,
  RecallInterval: { Years: 0, Months: 6, Weeks: 0, Days: 0 },
  RecallStatus: null,
  Note: "",
  IsDisabled: false,
  DisableUntilBalance: 0,
  DisableUntilDate: null,
  TimePatternOverride: "",
  ...more,
});
const recalls = [
  recallOf(1, 911, 1, "2027-02-10"),
  recallOf(2, 912, 1, inesDemo.Recall.Due, { RecallStatus: 951, Note: "Prefers mornings" }),
  recallOf(3, 912, 2, "2026-11-20", {
    RecallInterval: { Years: 2, Months: 0, Weeks: 0, Days: 0 },
    DateScheduled: "2027-01-14",
  }),
  recallOf(4, 913, 1, "2026-11-20"),
  recallOf(5, 440, 3, "2027-06-30"),
];

/** With a version for each row, as the API has it. */
const patFields = [
  ["Preferred day", "Friday"],
  ["Newsletter", "1"],
  ["Member since", "04/02/2019"],
  ["Courtesy credit", "25"],
  ["Old field", "See www.example.com"],
].map(([FieldName, FieldValue], at) => ({ PatFieldNum: at + 1, PatNum: 912, FieldName, FieldValue, version: 1 }));
const payorTypes = [
  { PayorTypeNum: 1, PatNum: 912, DateStart: "2019-04-02", SopCode: "EX002", Note: "", version: 1 },
  { PayorTypeNum: 2, PatNum: 912, DateStart: "2024-01-01", SopCode: "EX001", Note: "", version: 1 },
];
const etagOf = (number, version) => `"${number}-${version}"`;
const without = ({ version, ...row }) => row;
/** As `recalls` says it, with a version for each. */
const stamped = (row) => {
  row.version = (row.version ?? 0) + 1;
  row.DateTStamp = `2027-01-01T08:00:${String(row.version % 60).padStart(2, "0")}-08:00`;
  return row;
};
for (const row of recalls) {
  row.DateDueCalc = row.DateDue;
  row.Priority = "Normal";
  stamped(row);
}

/** A clone who is only in the list. */
const clone = { LName: "DEMO", FName: "INES", MiddleI: "M", Preferred: "", PatStatus: "Patient" };
/** The original first. */
const clones = [
  { PatNum: 912, Specialty: 971, ClinicNum: null },
  { PatNum: 1207, Specialty: 972, ClinicNum: null },
];
const own = {
  912: {
    PatientNote: { Pronoun: "SheHer", ICEName: "Jon Demo", ICEPhone: "(503)555-0140" },
    Insurance: [{ PatNum: 912, Items: plans }],
    Benefits: benefits,
    InsHistory: [{ PatPlanNum: 1, CodeGroupNum: 1, Quadrant: "", Dates: ["2026-11-12", "2026-05-14"] }],
    Picture: { DocNum: 1, CropX: 0, CropY: 30, CropW: 180, CropH: 180, DegreesRotated: 0, IsFlipped: false },
  },
  913: {
    PatRestrictions: [{ PatRestrictionNum: 1, PatRestrictType: "ApptSchedule" }],
  },
  440: {
    DiscountPlanSub: {
      DiscountSubNum: 1,
      DateEffective: "2025-12-31",
      DateTerm: "2026-12-30",
      SubNote: "Paid in cash",
    },
    DiscountPlan: {
      DiscountPlanNum: 1,
      Description: "Sample Savings",
      FeeSchedNum: 1,
      DefNum: 961,
      PlanNote: "Ends after a year",
      AnnualMax: 1500,
      ExamFreqLimit: 2,
      ProphyFreqLimit: 2,
      FluorideFreqLimit: -1,
      PerioFreqLimit: -1,
      LimitedExamFreqLimit: 0,
      XrayFreqLimit: 1,
      PAFreqLimit: -1,
    },
  },
  533: {
    InsPendings: [
      {
        InsPendingNum: 1,
        PatNum: 533,
        PatNumSubscriber: 655,
        Ordinal: 1,
        Relationship: "Spouse",
        SubscriberID: "SI-004419",
        Employer: "Example Works",
        CarrierName: "Test Insurance",
        Phone: "(503)555-0120",
        GroupName: "Test Dental Plan",
        GroupNum: "1002",
      },
    ],
  },
};

const refAttachOf = (RefAttachNum, ReferralNum, RefType, ItemOrder, more = {}) => ({
  RefAttachNum,
  ReferralNum,
  PatNum: 912,
  RefType,
  ItemOrder,
  RefDate: null,
  RefToStatus: "None",
  Note: "",
  IsTransitionOfCare: false,
  ProcNum: null,
  DateProcComplete: null,
  ProvNum: null,
  ...more,
});
const refAttaches = [
  refAttachOf(1, 191, "RefFrom", 1, { RefDate: "2024-03-14" }),
  refAttachOf(2, 192, "RefTo", 2, {
    RefDate: "2026-12-02",
    RefToStatus: "Scheduled",
    Note: "Root canal, then back for the crown",
    IsTransitionOfCare: true,
    ProvNum: 91,
  }),
].map(stamped);
const referralsOf = (PatNum) =>
  refAttaches.filter((one) => one.PatNum === PatNum).sort((one, other) => one.ItemOrder - other.ItemOrder);

function familyOf(PatNum, patients, has, refuse) {
  const needs = (permission, code = "permission_denied") => {
    if (!has.includes(permission)) throw refuse(403, code, "Not authorized", { Permissions: [permission] });
  };
  needs("FamilyModule");
  if (PatNum === 930) throw refuse(503, "api_unreachable", "No answer");
  const whole = (one) => ({ ...plain, ...one, ...special.get(one.PatNum) });
  const all = patients.map(whole);
  const shown = all.find((one) => one.PatNum === PatNum);
  if (!shown || PatNum === 929) throw refuse(404, "not_found", "No such patient");
  if (shown.PatStatus === "Archived") needs("ArchivedPatientSelect", "patient_archived");
  const { Guarantor, SuperFamily } = shown;
  const Members = all
    // Who was only started, or given up again, is in no family; but the window that is open for it shows it.
    .filter((one) => one.Guarantor === Guarantor && (one.PatStatus !== "Deleted" || one.PatNum === PatNum))
    .sort(
      (one, other) =>
        Number(other.PatNum === Guarantor) - Number(one.PatNum === Guarantor) ||
        (one.Birthdate ?? "9").localeCompare(other.Birthdate ?? "9"),
    );
  const fields = patFields.filter((one) => one.PatNum === PatNum);
  const [PayorType] = payorTypes
    .filter((one) => one.PatNum === PatNum)
    .sort((one, other) => other.DateStart.localeCompare(one.DateStart));
  return {
    PatNum,
    Family: { Guarantor, SuperFamily, Members },
    MemberFacts: Members.map((one) => ({ PatNum: one.PatNum, ...ageOf(one.Birthdate), IsMerged: false })),
    OtherPatients: [],
    Recalls: recalls.filter((one) => Members.some((member) => member.PatNum === one.PatNum)).map(without),
    RefAttaches: referralsOf(PatNum).map(without),
    PatFields: fields.map(without),
    PayorType: PayorType ? without(PayorType) : null,
    ETags: fields.map((one) => ({
      Resource: "patfields",
      Key: one.PatFieldNum,
      ETag: etagOf(one.PatFieldNum, one.version),
    })),
    Covers: Members.map((one) => one.PatNum),
    ...(SuperFamily && {
      SuperFamilyMembers: all
        .filter((one) => one.SuperFamily === SuperFamily)
        .map((one) => ({ ...one, HasSuperBilling: true, IsMerged: false, PatFields: [] })),
    }),
    ...(clones.some((one) => one.PatNum === PatNum) && {
      Clones: clones.map(({ isSynced, ...one }) => {
        const { LName, FName, MiddleI, Preferred, PatStatus } = all.find((row) => row.PatNum === one.PatNum) ?? clone;
        return { LName, FName, MiddleI, Preferred, PatStatus, ...one };
      }),
    }),
    ...own[PatNum],
  };
}

// ---- The picture ----

const crcOf = (bytes) => {
  let crc = ~0;
  for (const byte of bytes) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  }
  return ~crc >>> 0;
};
const chunk = (type, data) => {
  const named = Buffer.concat([Buffer.from(type), data]);
  const around = Buffer.alloc(named.length + 8);
  around.writeUInt32BE(data.length, 0);
  named.copy(around, 4);
  around.writeUInt32BE(crcOf(named), named.length + 4);
  return around;
};

/** A head and shoulders in two colors: nobody. */
function picture() {
  const [width, height] = [200, 240];
  const lines = [];
  for (let y = 0; y < height; y++) {
    const line = [0];
    for (let x = 0; x < width; x++) {
      const isHead = Math.hypot(x - 100, y - 85) < 42;
      const isBody = Math.hypot((x - 100) / 1.1, y - 215) < 75;
      line.push(...(isHead ? [240, 205, 175] : isBody ? [60, 90, 150] : [214, 226, 238]));
    }
    lines.push(Buffer.from(line));
  }
  const head = Buffer.alloc(13);
  head.writeUInt32BE(width, 0);
  head.writeUInt32BE(height, 4);
  head.set([8, 2], 8);
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", head),
    chunk("IDAT", deflateSync(Buffer.concat(lines))),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

// ---- What is saved ----

/** A row with a version: the save has to name the one that was read. */
function changing(rows, key, number, request, refuse) {
  const at = rows.findIndex((one) => one[key] === Number(number));
  if (at < 0) throw refuse(404, "not_found", "It is gone");
  if (request.headers["if-match"] !== etagOf(number, rows[at].version))
    throw refuse(412, "precondition_failed", "Changed by somebody else");
  return at;
}

/**
 * What is asked, as `METHOD address`, and what answers it. `refuse` makes what is thrown for a refusal. Each gets the session with what came
 * (`given`, `request`) and what goes back (`answer`).
 */
export function familyAnswers(patients, refuse) {
  const may = ({ user }, permission) => {
    if (!user.has.includes(permission))
      throw refuse(403, "permission_denied", "Not authorized", { Permissions: [permission] });
  };
  /** The page as it is after a save, when the save asked for it. */
  const withScreen = ({ user, request }, row = {}) => {
    const [Operation, query] = (request.headers["openpms-screen"] ?? "").split("?");
    if (Operation !== "getFamilyModule") return row;
    const PatNum = Number(new URLSearchParams(query).get("PatNum"));
    return { ...row, Screen: { Operation, Result: "There", Body: familyOf(PatNum, patients, user.has, refuse) } };
  };
  /** Create, change and delete of one kind of row. */
  const saves = (name, rows, key) => [
    [
      new RegExp(`^POST /api/v1/${name}$`),
      (from) => {
        const number = Math.max(0, ...rows.map((one) => one[key])) + 1;
        rows.push({ [key]: number, ...from.given, version: 1 });
        return withScreen(from, without(rows.at(-1)));
      },
    ],
    [
      new RegExp(`^PUT /api/v1/${name}/(\\d+)$`),
      (from, _, number) => {
        const at = changing(rows, key, number, from.request, refuse);
        rows[at] = { ...rows[at], ...from.given, version: rows[at].version + 1 };
        return withScreen(from, without(rows[at]));
      },
    ],
    [
      new RegExp(`^DELETE /api/v1/${name}/(\\d+)$`),
      (from, _, number) => {
        rows.splice(changing(rows, key, number, from.request, refuse), 1);
        return withScreen(from);
      },
    ],
  ];
  const put = (PatNum, fields) => {
    special.set(PatNum, { ...special.get(PatNum), ...fields });
    Object.assign(patients.find((one) => one.PatNum === PatNum) ?? {}, fields);
  };
  // Who may edit a patient sees the family here too.
  const wholeFamily = (PatNum) => {
    const { Family, MemberFacts } = familyOf(PatNum, patients, ["FamilyModule", "ArchivedPatientSelect"], refuse);
    return { ...Family, MemberFacts };
  };
  return [
    [
      /^GET \/api\/v1\/familymodules\/(\d+)$/,
      ({ user }, _, number) => familyOf(Number(number), patients, user.has, refuse),
    ],
    // The one of the made-up card. All other files are those of Imaging.
    [/^GET \/api\/v1\/documents\/1\/File$/, picture],
    [
      /^GET \/api\/v1\/patplans\/Summary$/,
      (from, query) => {
        const any = ["FamilyModule", "TPModule", "ClaimView", "AccountModule"];
        if (!any.some((one) => from.user.has.includes(one))) may(from, "FamilyModule");
        return summaryOf(Number(query.get("PatNum")));
      },
    ],
    [
      /^GET \/api\/v1\/payortypes$/,
      (from, query) => {
        may(from, "FamilyModule");
        const Items = payorTypes.filter((one) => one.PatNum === Number(query.get("PatNum"))).map(without);
        return { Items, ServerDateTime: new Date().toISOString() };
      },
    ],
    [
      /^GET \/api\/v1\/payortypes\/(\d+)$/,
      ({ answer }, _, number) => {
        const row = payorTypes.find((one) => one.PayorTypeNum === Number(number));
        if (!row) throw refuse(404, "not_found", "It is gone");
        answer.setHeader("ETag", etagOf(number, row.version));
        return without(row);
      },
    ],
    [
      /^POST \/api\/v1\/patients\/(\d+)\/ShowField$/,
      (from, _, number) => {
        may(from, from.given.Field === "SSN" ? "PatientSSNView" : "PatientDOBView");
        if (from.given.Field === "SSN") return hidden;
        return { Birthdate: patients.find((one) => one.PatNum === Number(number))?.Birthdate };
      },
    ],
    ...editAnswers({
      people: patients,
      refuse,
      may,
      withScreen,
      familyOf: wholeFamily,
      put,
      referrals: (PatNum) => referralsOf(PatNum).map(without),
    }),
    ...changeAnswers({
      patients,
      clones,
      refuse,
      may,
      withScreen,
      put,
      familyOf: wholeFamily,
      rowOf: (PatNum) => {
        const row = patients.find((one) => one.PatNum === PatNum);
        if (!row) throw refuse(404, "not_found", "No such patient");
        return { ...plain, ...row, ...special.get(PatNum) };
      },
    }),
    ...insuranceAnswers({
      own,
      plans,
      groups: lists.CodeGroups,
      carriers: editLists.Carriers,
      superOf: (PatNum) => patients.find((one) => one.PatNum === PatNum)?.SuperFamily,
      refuse,
      may,
      withScreen,
    }),
    [
      /^GET \/api\/v1\/recalls\/(\d+)$/,
      ({ answer }, _, number) => {
        const row = recalls.find((one) => one.RecallNum === Number(number));
        if (!row) throw refuse(404, "not_found", "It is gone");
        answer.setHeader("ETag", etagOf(number, row.version));
        return without(row);
      },
    ],
    [
      /^POST \/api\/v1\/recalls\/Synch$/,
      ({ given }) => ({ Items: recalls.filter((one) => one.PatNum === given.PatNum).map(without), Next: null }),
    ],
    [
      /^POST \/api\/v1\/recalls$/,
      (from) => {
        const RecallNum = Math.max(...recalls.map((one) => one.RecallNum)) + 1;
        const { PatNum, RecallTypeNum, DateDue = null, ...more } = from.given;
        const interval = lists.RecallTypes.find((one) => one.RecallTypeNum === RecallTypeNum).DefaultInterval;
        recalls.push(
          stamped(recallOf(RecallNum, PatNum, RecallTypeNum, DateDue, { RecallInterval: interval, ...more })),
        );
        return withScreen(from, without(recalls.at(-1)));
      },
    ],
    [
      /^POST \/api\/v1\/recalls\/(\d+)\/SwitchType$/,
      (from, _, number) => {
        const row = recalls.find((one) => one.RecallNum === Number(number));
        const { RecallTypeNum } = from.given;
        const { DefaultInterval } = lists.RecallTypes.find((one) => one.RecallTypeNum === RecallTypeNum);
        stamped(Object.assign(row, { RecallTypeNum, RecallInterval: DefaultInterval }));
        return withScreen(from, without(row));
      },
    ],
    [
      /^PUT \/api\/v1\/recalls\/(\d+)$/,
      (from, _, number) => {
        const row = recalls[changing(recalls, "RecallNum", number, from.request, refuse)];
        return withScreen(from, without(stamped(Object.assign(row, from.given))));
      },
    ],
    [
      /^DELETE \/api\/v1\/recalls\/(\d+)$/,
      (from, _, number) => {
        recalls.splice(changing(recalls, "RecallNum", number, from.request, refuse), 1);
        return withScreen(from);
      },
    ],
    [
      /^GET \/api\/v1\/patients\/(\d+)\/Referrals$/,
      (_, __, number) => ({
        PatNum: Number(number),
        RefAttaches: referralsOf(Number(number)).map((one) => ({
          ...without(one),
          ETag: etagOf(one.RefAttachNum, one.version),
        })),
        Procedures: [],
        Slips: Number(number) === 912 ? [{ SheetNum: 1, DateTimeSheet: "2026-12-02T09:30:00", ReferralNum: 192 }] : [],
        PriProv: 91,
        LastVisitProvNum: null,
        Covers: [Number(number)],
      }),
    ],
    [
      /^POST \/api\/v1\/refattaches$/,
      (from) => {
        may(from, "RefAttachAdd");
        const { PatNum, ReferralNum, RefType, ...more } = from.given;
        const RefAttachNum = Math.max(0, ...refAttaches.map((one) => one.RefAttachNum)) + 1;
        const row = refAttachOf(RefAttachNum, ReferralNum, RefType, referralsOf(PatNum).length + 1, {
          PatNum,
          ...more,
        });
        refAttaches.push(stamped(row));
        return withScreen(from, without(row));
      },
    ],
    [
      /^POST \/api\/v1\/refattaches\/(\d+)\/Move$/,
      (from, _, number) => {
        may(from, "RefAttachAdd");
        const row = refAttaches.find((one) => one.RefAttachNum === Number(number));
        const all = referralsOf(row.PatNum);
        const other = all[all.indexOf(row) + (from.given.Direction === "Up" ? -1 : 1)];
        if (other) {
          const place = row.ItemOrder;
          row.ItemOrder = other.ItemOrder;
          other.ItemOrder = place;
          stamped(row);
          stamped(other);
        }
        return withScreen(from, without(row));
      },
    ],
    [
      /^PUT \/api\/v1\/refattaches\/(\d+)$/,
      (from, _, number) => {
        may(from, "RefAttachAdd");
        const row = refAttaches[changing(refAttaches, "RefAttachNum", number, from.request, refuse)];
        return withScreen(from, without(stamped(Object.assign(row, from.given))));
      },
    ],
    [
      /^DELETE \/api\/v1\/refattaches\/(\d+)$/,
      (from, _, number) => {
        may(from, "RefAttachDelete");
        refAttaches.splice(changing(refAttaches, "RefAttachNum", number, from.request, refuse), 1);
        return withScreen(from);
      },
    ],
    ...saves("patfields", patFields, "PatFieldNum"),
    ...saves("payortypes", payorTypes, "PayorTypeNum"),
  ];
}
