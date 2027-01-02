// SPDX-License-Identifier: AGPL-3.0-or-later
// Made-up answers for Treatment Plan, in the shapes of the API's specification: the lists, the screen, what its panels read, and its saves, which
// are kept until the program ends. People and codes are those of people.mjs; amounts are invented, and the sums of a row are right.
//
//   912  Ines Demo: two insurances; an active and an inactive plan, and two saved ones to choose from; predeterminations in every state
//   440  the same insurances; a frequency limit, a signed plan and the declined one beside it
//   913  nothing at all
//   914  a discount plan, and an old saved plan from a time with insurance
//   915  many plans and many rows: the first answer leaves most of them out
//   916  treatment without a plan: nothing is in step yet
//   917  the request fails
//   918  deleted by somebody else
//   others  one plan with two procedures, no insurance. Archived ones need a permission
import { inesDemo, codes as known, staff } from "../../../../dev/people.mjs";
import { pass } from "../../../../dev/world.mjs";
import { entriesOf, lackingOf, quickButtons } from "./adding.mjs";

const today = new Date().toLocaleDateString("en-CA", { timeZone: "America/Los_Angeles" });
const year = Number(today.slice(0, 4));
const day = (back) => new Date(Date.parse(`${today}T12:00:00Z`) - back * 86_400_000).toISOString().slice(0, 10);

// ---- Lists ----

const red = -4194304;
const blue = -16744256;
const green = -16744384;
const white = -1;
const defs = [
  [301, "TxPriorities", "1", "", red],
  [302, "TxPriorities", "2", "", blue],
  [303, "TxPriorities", "Next", "", green],
  [304, "TxPriorities", "Wait", "", white],
  [305, "TxPriorities", "Old priority", "", white, true],
  [321, "Prognosis", "Good", "", white],
  [322, "Prognosis", "Guarded", "", white],
  [331, "Diagnosis", "Worn", "W", white],
].map(([DefNum, Category, ItemName, ItemValue, ItemColor, IsHidden = false], ItemOrder) => ({
  DefNum,
  Category,
  ItemOrder,
  ItemName,
  ItemValue,
  ItemColor,
  IsHidden,
}));

/** What each code is for. */
const areas = ["Surf", "Tooth", "Tooth", "Mouth", "Tooth", "Surf", "Mouth", "Arch", "Quad", "Surf", "Surf", "Mouth"];
const codes = known.map(({ ProcCode, Descript }, index) => ({
  CodeNum: 501 + index,
  ProcCode,
  Descript,
  AbbrDesc: Descript.split(" ")
    .map((word) => word.slice(0, 4))
    .join(""),
  TreatArea: areas[index],
  LaymanTerm: "",
  PaintType: /filling/i.test(Descript)
    ? "FillingLight"
    : /build-up/i.test(Descript)
      ? "PostBU"
      : /crown/i.test(Descript)
        ? "CrownLight"
        : "None",
  PaintText: "",
  GraphicColor: 0,
}));
const users = staff.map(({ UserName, FName, LName, Title }, index) => ({
  UserNum: index + 1,
  UserName: Title ? `${Title} ${LName}` : FName ? `${FName} ${LName}` : UserName,
  IsHidden: false,
  ProvNum: UserName === "example" ? 11 : null,
}));
/** The layout of a treatment plan, with a box for each of the two who sign. */
const layout = 73;

export const treatmentPlanLists = {
  Carriers: [
    { CarrierNum: 41, CarrierName: "Sample Insurance" },
    { CarrierNum: 42, CarrierName: "Example Mutual" },
  ],
  ClinicPrefs: [],
  Clinics: [],
  Defs: defs,
  DisplayFields: [],
  Prefs: [
    ["InsChecksFrequency", "1"],
    ["TreatPlanSortByTooth", "0"],
    ["TreatPlanShowCompleted", "1"],
    ["UseInternationalToothNumbers", "0"],
    ["LanguageAndRegion", "en-US"],
    ["EasyHidePublicHealth", "0"],
    ["TreatPlanPromptSave", "1"],
    ["TreatPlanSaveSignedToPdf", "1"],
    ["SheetsDefaultTreatmentPlan", String(layout)],
    ["PracticeTitle", "Example Dental Practice"],
    ["TreatPlanDiscountPercent", "10"],
    ["TreatmentPlanNote", "Amounts are an estimate. What insurance doesn't pay is the patient's part."],
  ].map(([PrefName, ValueString], index) => ({ PrefNum: index + 1, PrefName, ValueString, Comments: "" })),
  ProcedureCodes: codes,
  Programs: [{ ProgramNum: 61, ProgName: "MadeUp", ProgDesc: "Made Up", Enabled: true }],
  Providers: [
    { ProvNum: 11, Abbr: "EXAM" },
    { ProvNum: 12, Abbr: "MUST" },
  ],
  SheetDefs: [
    { SheetDefNum: 71, Description: "Sample consent", SheetType: "Consent" },
    { SheetDefNum: 72, Description: "Example consent", SheetType: "Consent" },
    { SheetDefNum: layout, Description: "Sample plan", SheetType: "TreatmentPlan" },
  ],
  SheetFieldDefs: [
    { FieldType: "SigBox", FieldName: "Patient", CanElectronicallySign: false },
    { FieldType: "InputField", FieldName: "SignatureText" },
    { FieldType: "SigBoxPractice", FieldName: "Practice", CanElectronicallySign: true },
  ].map((field, at) => ({
    SheetFieldDefNum: 91 + at,
    SheetDefNum: layout,
    IsSigProvRestricted: false,
    Language: "",
    ...field,
  })),
  ToolButItems: [{ ToolButItemNum: 81, ProgramNum: 61, ToolBar: "TreatmentPlanModule", ButtonText: "Made Up" }],
  Userods: users,
};

// ---- Procedures ----

const cents = (amount) => Math.round(amount * 100) / 100;

/** A planned procedure. What insurance pays is given; the patient's part follows from it. */
function planned(ProcNum, code, more = {}) {
  const { fee = 100, pri, sec, priBase = pri, secBase = sec, writeOff = 0, discount = 0, tax = 0, dplan = null } = more;
  const paid = dplan ?? (pri ?? 0) + (sec ?? 0);
  const paidBase = dplan ?? (priBase ?? 0) + (secBase ?? 0);
  const rest = (amount) => cents(Math.max(0, fee - amount - writeOff - discount + tax));
  const coverage = (PlanNum, InsEst, BaseEst, note, deductible = 0) => ({
    PlanNum,
    InsSubNum: PlanNum + 100,
    HasEstimate: true,
    NoBillIns: false,
    InsEst,
    BaseEst,
    DeductibleApplied: deductible,
    IsZeroForFrequency: Boolean(note),
    FrequencyNote: note ?? "",
  });
  return {
    ProcNum,
    Priority: null,
    ETag: `"p${ProcNum}"`,
    CodeNum: 500 + code,
    MedicalCode: "",
    ProcNumLab: null,
    ProcStatus: "TP",
    ToothNum: "",
    ToothRange: "",
    Surf: "",
    IsLingualClassV: false,
    Dx: null,
    Prognosis: null,
    ProvNum: 11,
    ClinicNum: null,
    DateTP: day(30),
    ProcDate: day(30),
    NoBillIns: false,
    AptNum: null,
    AptStatus: null,
    PlannedAptNum: null,
    FeeAmt: fee,
    CatPercUCR: fee,
    TaxAmt: tax,
    ProcDiscount: discount,
    DiscountPlanAmt: dplan,
    IsOverFrequency: false,
    IsOverAnnualMax: false,
    WriteOff: writeOff,
    FeeAllowed: pri === undefined ? 0 : fee - writeOff,
    Coverages: [
      ...(pri === undefined ? [] : [coverage(21, pri, priBase, more.note, more.deductible)]),
      ...(sec === undefined ? [] : [coverage(22, sec, secBase)]),
    ],
    PatAmt: rest(paid),
    PatAmtWithoutMax: rest(paidBase),
    EstimateDate: more.asOf ?? today,
    IsByAppointment: false,
    EstimateNotes: "",
    HasSubstCode: false,
    PreAuthNeed: null,
    ...more.row,
  };
}

/** The same, kept in a saved plan. */
function saved(ProcTPNum, TreatPlanNum, PatNum, order, row, more = {}) {
  const code = codes[row.CodeNum - 501];
  return {
    ProcTPNum,
    TreatPlanNum,
    PatNum,
    ProcNumOrig: row.ProcNum,
    ItemOrder: order,
    Priority: row.Priority,
    ToothNumTP: row.ToothNum,
    // As it is shown: a Class V by its own letters.
    Surf: row.Surf === "V" ? "B5" : row.Surf,
    ProcCode: code.ProcCode,
    Descript: code.Descript,
    FeeAmt: row.FeeAmt,
    PriInsAmt: row.Coverages[0]?.InsEst ?? 0,
    SecInsAmt: row.Coverages[1]?.InsEst ?? 0,
    PatAmt: row.PatAmt,
    Discount: cents(row.WriteOff + row.ProcDiscount),
    Prognosis: "",
    Dx: "",
    ProcAbbr: code.AbbrDesc,
    FeeAllowed: row.FeeAllowed ?? -1,
    TaxAmt: row.TaxAmt,
    ProvNum: row.ProvNum,
    DateTP: row.DateTP,
    ClinicNum: null,
    CatPercUCR: row.CatPercUCR,
    IsDone: false,
    AptNum: null,
    AptStatus: null,
    PlannedAptNum: null,
    IsLingualClassV: false,
    HasSubstCode: false,
    ProcNumLab: null,
    ...more,
  };
}

function plan(TreatPlanNum, TPStatus, Heading, more = {}) {
  return {
    TreatPlanNum,
    TPStatus,
    Heading,
    Note: "",
    TPType: "Insurance",
    DateTP: null,
    ResponsParty: null,
    ResponsPartyName: null,
    DateTDeclined: null,
    TreatPlanNumChosen: null,
    UserNumPresenter: null,
    DocNum: null,
    IsFileThere: null,
    IsSignedByPatient: false,
    IsSignedByPractice: false,
    IsUnassigned: false,
    IsRowsLeftOut: false,
    ...more,
  };
}

// ---- The patients ----

/** The made-up PDF that Imaging has of each patient. */
const copyOf = (PatNum) => PatNum * 1000 + 5;

const insurance = [
  { PatPlanNum: 31, Ordinal: 1, InsSubNum: 121, PlanNum: 21, CarrierNum: 41, PlanType: "p" },
  { PatPlanNum: 32, Ordinal: 2, InsSubNum: 122, PlanNum: 22, CarrierNum: 42, PlanType: "" },
];

const left = ["FamilyAnnualMax", "FamilyDeductible", "AnnualMax", "Deductible", "DeductibleRemaining"].concat(
  "Remaining",
  "PendingInsEst",
  "InsUsed",
);
const coverageLeft = (amounts, index) => ({
  PatPlanNum: 31 + index,
  ...Object.fromEntries(left.map((name, at) => [name, amounts[at]])),
});

const visitOn = (day) => inesDemo.Visits.findIndex(({ At }) => At.startsWith(day));
/** Overview answers with the visits, and numbers them from 9101 on. */
const booked = (day) => ({ AptNum: 9101 + visitOn(day), AptStatus: "Scheduled" });

/** Ines Demo, with the amounts of the designs: 1,970.00 in fees, of which 532.00 are hers. */
function ofInes(PatNum, asOf) {
  const at = { asOf };
  const filling = { ...at, writeOff: 30 };
  const rows = [
    planned(7001, 1, {
      ...filling,
      fee: 230,
      pri: 120,
      priBase: 160,
      sec: 20,
      row: { Priority: 301, ToothNum: "3", Surf: "MO", ...booked("2027-01-14") },
    }),
    planned(7002, 1, {
      ...filling,
      fee: 180,
      pri: 120,
      sec: 15,
      row: { Priority: 301, ToothNum: "19", Surf: "V", PreAuthNeed: "Carrier", ...booked("2027-01-14") },
    }),
    planned(7003, 3, {
      ...at,
      fee: 260,
      pri: 130,
      sec: 65,
      writeOff: 20,
      row: { Priority: 302, ToothNum: "14", ...booked("2026-12-31") },
    }),
    planned(7004, 2, {
      ...at,
      fee: 1180,
      pri: 500,
      sec: 160,
      writeOff: 180,
      row: { Priority: 302, ToothNum: "14", Prognosis: 321, Dx: 331, ...booked("2026-12-31") },
    }),
    planned(7005, 4, { ...at, fee: 120, pri: 0, sec: 48, row: { Priority: 303, ProvNum: 12 } }),
  ];
  const splint = [
    rows[0],
    rows[1],
    planned(7006, 2, {
      ...at,
      fee: 1180,
      pri: 500,
      sec: 160,
      writeOff: 180,
      row: { Priority: 302, ToothNum: "12", ProcStatus: "TPi" },
    }),
    planned(7007, 8, {
      ...at,
      fee: 420,
      pri: 210,
      sec: 0,
      writeOff: 20,
      row: { Surf: "U", ProcStatus: "TPi", PreAuthNeed: "Carrier" },
    }),
  ];
  const small = planned(7008, 10, {
    fee: 210,
    pri: 90,
    sec: 30,
    writeOff: 30,
    row: { Priority: 302, ToothNum: "14", Surf: "MOD" },
  });
  const copies = (TreatPlanNum, from, these) =>
    these.map((row, index) => saved(from + index, TreatPlanNum, PatNum, index, row));
  return {
    PatPlans: insurance,
    Summary: {
      Coverages: [
        [3000, 150, 1500, 50, 0, 1050, 127.4, 322.6],
        [null, null, 1000, null, null, 1000, 0, 0],
      ].map(coverageLeft),
      DiscountPlanUsed: null,
    },
    TreatPlans: [
      plan(5520, "Active", "Active Treatment Plan", {
        Note: "Amounts are an estimate. What insurance doesn't pay is the patient's part.",
        Rows: rows,
      }),
      plan(5521, "Inactive", "With a splint", {
        Note: "Made-up note: the splint first, then the crown on 12.",
        Rows: splint,
      }),
      plan(5522, "Saved", "Crown on 14", {
        DateTP: "2026-12-31",
        UserNumPresenter: 2,
        ResponsParty: 911,
        ResponsPartyName: { LName: "Demo", FName: "Jay", MiddleI: "", Preferred: "" },
        SavedRows: copies(5522, 8001, rows),
      }),
      plan(5523, "Saved", "Filling on 14", {
        DateTP: "2026-12-31",
        UserNumPresenter: 2,
        SavedRows: copies(5523, 8011, [rows[0], rows[1], small, rows[4]]),
      }),
    ],
    PreAuths: [
      { ClaimNum: 4466, DateSent: "2026-12-06", ClaimStatus: "R", PlanNum: 21, CarrierNum: 41, ProcNums: [7004] },
      { ClaimNum: 4470, DateSent: "2026-12-18", ClaimStatus: "S", PlanNum: 21, CarrierNum: 41, ProcNums: [7006] },
    ].map((one) => ({ ...one, ClinicNum: null, MedType: "Dental" })),
  };
}

/** Two insurances. In the next year the limit is over, and the year's maximum is there again. */
function withInsurance(PatNum, asOf) {
  const isNext = Number(asOf.slice(0, 4)) > year;
  const at = { asOf };
  const limit = isNext
    ? { pri: 96, sec: 12 }
    : {
        pri: 0,
        sec: 48,
        note: `Frequency limit 1 per 12 months, last ${Number(day(90).slice(5, 7))}/${Number(day(90).slice(8))}/${day(90).slice(0, 4)}, per the payer`,
      };
  const rows = [
    planned(7001, 1, {
      ...at,
      fee: 230,
      pri: 120,
      priBase: 160,
      sec: 20,
      writeOff: 30,
      deductible: 50,
      row: { Priority: 301, ToothNum: "3", Surf: "MO", AptNum: 9102, AptStatus: "Scheduled" },
    }),
    planned(7002, 1, {
      ...at,
      fee: 180,
      pri: 120,
      sec: 15,
      writeOff: 30,
      row: { Priority: 301, ToothNum: "19", Surf: "V", HasSubstCode: true },
    }),
    planned(7003, 3, {
      ...at,
      fee: 260,
      pri: 130,
      sec: 65,
      writeOff: 20,
      row: { Priority: 302, ToothNum: "14", PreAuthNeed: "Practice" },
    }),
    planned(7004, 2, {
      ...at,
      fee: 1180,
      pri: isNext ? 500 : 410,
      priBase: 500,
      sec: 250,
      writeOff: 180,
      row: { Priority: 302, ToothNum: "14", PreAuthNeed: "Carrier", Prognosis: 321, Dx: 331 },
    }),
    planned(7005, 4, {
      ...at,
      fee: 120,
      ...limit,
      writeOff: 0,
      row: { Priority: 303, ProvNum: 12, PlannedAptNum: 9103, PreAuthNeed: "Practice" },
    }),
    planned(7006, 9, {
      ...at,
      fee: 1450,
      pri: 0,
      sec: 0,
      discount: 100,
      row: { Surf: "UR", NoBillIns: true, FeeAllowed: null },
    }),
  ];
  const other = [
    { ...rows[3], Priority: 301 },
    planned(7007, 8, { ...at, fee: 420, pri: 210, sec: 0, writeOff: 20, row: { Surf: "U", ProcStatus: "TPi" } }),
  ];
  const before = planned(6901, 2, {
    fee: 1120,
    pri: 500,
    sec: 0,
    writeOff: 170,
    row: { Priority: 301, ToothNum: "30" },
  });
  const buildUp = planned(6902, 3, {
    fee: 240,
    pri: 120,
    sec: 0,
    writeOff: 20,
    row: { Priority: 301, ToothNum: "30" },
  });
  return {
    PatPlans: insurance,
    Summary: {
      Coverages: [
        [3000, 150, 1500, 50, isNext ? 50 : 0, isNext ? 1500 : 410, isNext ? 0 : 160, isNext ? 0 : 930],
        [null, null, 1000, null, null, 1000, 0, 0],
      ].map(coverageLeft),
      DiscountPlanUsed: null,
    },
    TreatPlans: [
      plan(5530, "Active", "Active Treatment Plan", {
        Note: "Mornings are best.",
        Rows: rows,
      }),
      plan(5531, "Inactive", "With a splint", { Rows: other }),
      plan(5510, "Saved", "Crown on 30", {
        DateTP: day(200),
        IsSignedByPatient: true,
        IsSignedByPractice: true,
        DocNum: copyOf(PatNum),
        IsFileThere: true,
        UserNumPresenter: 2,
        Note: "Signed at the visit.",
        SavedRows: [
          saved(8101, 5510, PatNum, 0, buildUp, { IsDone: true }),
          saved(8102, 5510, PatNum, 1, before, { AptNum: 9104, AptStatus: "UnschedList" }),
        ],
      }),
      plan(5511, "Saved", "Filling on 30", {
        DateTP: day(200),
        DateTDeclined: `${day(199)}T10:30:00-08:00`,
        TreatPlanNumChosen: 5510,
        SavedRows: [
          saved(
            8103,
            5511,
            PatNum,
            0,
            planned(6903, 1, { fee: 230, pri: 120, sec: 0, writeOff: 30, row: { ToothNum: "30", Surf: "MODBL" } }),
          ),
        ],
      }),
    ],
    PreAuths: [
      { ClaimNum: 4471, DateSent: day(25), ClaimStatus: "S", PlanNum: 21, CarrierNum: 41, ProcNums: [7001, 7002] },
      { ClaimNum: 4402, DateSent: day(210), ClaimStatus: "R", PlanNum: null, CarrierNum: null, ProcNums: [6901] },
    ].map((one) => ({ ...one, ClinicNum: null, MedType: "Dental" })),
  };
}

const withDiscountPlan = (PatNum) => ({
  DiscountPlanSub: {
    DiscountSubNum: 1,
    DiscountPlanNum: 2,
    PatNum,
    DateEffective: `${year}-01-01`,
    DateTerm: null,
    SubNote: "",
  },
  DiscountPlan: { DiscountPlanNum: 2, Description: "Sample savings plan", AnnualMax: 1000, IsHidden: false },
  Summary: { Coverages: [], DiscountPlanUsed: 240 },
  TreatPlans: [
    plan(5600, "Active", "Active Treatment Plan", {
      TPType: "Discount",
      Rows: [
        planned(7101, 4, { fee: 120, dplan: 24, row: { Priority: 301 } }),
        planned(7102, 2, { fee: 1180, dplan: 236, row: { Priority: 302, ToothNum: "8" } }),
        planned(7103, 7, { fee: 90, dplan: 0, row: { Priority: 302, IsOverFrequency: true } }),
      ],
    }),
    plan(5590, "Saved", "From before", {
      DateTP: day(900),
      SavedRows: [
        saved(
          8201,
          5590,
          PatNum,
          0,
          planned(7090, 1, { fee: 180, pri: 110, writeOff: 20, row: { ToothNum: "5", Surf: "DO" } }),
        ),
      ],
    }),
  ],
});

function withMany(PatNum, TreatPlanNum) {
  const rows = (from, count) =>
    Array.from({ length: count }, (_, index) => {
      const code = (index % 3) + 1;
      return planned(from + index, code, {
        fee: 100 + index,
        row: {
          Priority: [301, 302, 303, null][Math.floor((index * 4) / count)],
          ToothNum: String((index % 32) + 1),
          Surf: code === 1 ? "MO" : "",
        },
      });
    });
  const whole = [
    plan(5700, "Active", "Active Treatment Plan", { Rows: rows(20000, 240) }),
    ...Array.from({ length: 6 }, (_, index) =>
      plan(5701 + index, "Inactive", `Option ${index + 1}`, { Rows: rows(21000 + index * 100, 12) }),
    ),
    ...Array.from({ length: 12 }, (_, index) =>
      plan(5650 + index, "Saved", `Saved option ${index + 1}`, {
        DateTP: day(400 - index * 20),
        SavedRows: rows(22000 + index * 10, 4).map((row, at) =>
          saved(8300 + index * 10 + at, 5650 + index, PatNum, at, row),
        ),
      }),
    ),
  ];
  return {
    TreatPlans: whole.map((one, index) => {
      // The first plan, and of the saved ones the newest ten.
      const isThere = TreatPlanNum ? one.TreatPlanNum === TreatPlanNum : index === 0 || index > 8;
      return isThere ? one : { ...one, IsRowsLeftOut: true, Rows: undefined, SavedRows: undefined };
    }),
  };
}

const simple = () => ({
  TreatPlans: [
    plan(5900, "Active", "Active Treatment Plan", {
      Rows: [
        planned(7901, 1, { fee: 180, row: { Priority: 301, ToothNum: "12", Surf: "DO" } }),
        planned(7902, 4, { fee: 120 }),
      ],
    }),
  ],
});

/** The plans of whoever something was saved for, by patient. What insurance pays stays as it was for the day on which that happened. */
const memory = new Map();
const versionOf = (record) => `"${record.version ?? 0}"`;

function screenOf(patient, asOf, TreatPlanNum) {
  const kept = memory.get(patient.PatNum);
  const { PatNum } = patient;
  const own =
    PatNum === 912
      ? ofInes(PatNum, asOf)
      : PatNum === 440
        ? withInsurance(PatNum, asOf)
        : PatNum === 913
          ? {}
          : PatNum === 914
            ? withDiscountPlan(PatNum)
            : PatNum === 915
              ? withMany(PatNum, TreatPlanNum)
              : PatNum === 916
                ? { IsInStep: false }
                : simple();
  const screen = {
    PatNum,
    Patient: PatNum === 918 ? { ...patient, PatStatus: "Deleted" } : patient,
    AsOf: asOf,
    IsSortedByTooth: false,
    IsInStep: true,
    PatPlans: [],
    HasInvalidPatPlans: false,
    InvalidPatPlans: [],
    DiscountPlanSub: null,
    DiscountPlan: null,
    TreatPlans: [],
    Summary: { Coverages: [], DiscountPlanUsed: null },
    PreAuths: [],
    Covers: { PatNums: [PatNum] },
    ...own,
    ...(kept && { TreatPlans: kept }),
  };
  screen.ETags = screen.TreatPlans.flatMap((one) => [
    { Resource: "treatplans", Key: one.TreatPlanNum, ETag: versionOf(one) },
    ...(one.SavedRows ?? []).map((row) => ({ Resource: "proctps", Key: row.ProcTPNum, ETag: versionOf(row) })),
  ]);
  return screen;
}

/** A plan as its own window reads it. */
const wholePlan = (one, PatNum) => ({
  TreatPlanNum: one.TreatPlanNum,
  PatNum,
  DateTP: one.DateTP,
  Heading: one.Heading,
  Note: one.Note,
  TPStatus: one.TPStatus,
  TPType: one.TPType,
  ResponsParty: one.ResponsParty,
  DocNum: one.DocNum,
  UserNumPresenter: one.UserNumPresenter,
  SecUserNumEntry: 1,
  SecDateEntry: one.DateTP,
  Signature: one.IsSignedByPatient ? "made up" : "",
  SignaturePractice: one.IsSignedByPractice ? "made up" : "",
  SignatureText: one.SignatureText ?? (one.IsSignedByPatient ? "Carla Model" : ""),
  SignaturePracticeText: one.SignaturePracticeText ?? (one.IsSignedByPractice ? "Dr. Example" : ""),
  DateTSigned: one.IsSignedByPatient ? `${one.DateTP}T10:20:00-08:00` : null,
  DateTPracticeSigned: one.IsSignedByPractice ? `${one.DateTP}T10:25:00-08:00` : null,
  DateTDeclined: one.DateTDeclined,
  TreatPlanNumChosen: one.TreatPlanNumChosen,
});

function editWindow(screen, TreatPlanNum) {
  const current = screen.TreatPlans.filter((one) => one.TPStatus !== "Saved");
  const one = current.find((other) => other.TreatPlanNum === TreatPlanNum);
  if (!one && TreatPlanNum) return undefined;
  const procedures = new Map();
  for (const { TreatPlanNum: number, Rows = [] } of current)
    for (const row of Rows) {
      const found = procedures.get(row.ProcNum) ?? {
        ...Object.fromEntries(
          [
            "ProcNum",
            "ProcStatus",
            "Priority",
            "CodeNum",
            "ToothNum",
            "ToothRange",
            "Surf",
            "IsLingualClassV",
            "ProcNumLab",
          ]
            .concat("ProcDate", "AptNum", "AptStatus", "PlannedAptNum")
            .map((name) => [name, row[name]]),
        ),
        PlannedAptStatus: row.PlannedAptNum ? "Planned" : null,
        TreatPlanNums: [],
      };
      found.TreatPlanNums.push(number);
      procedures.set(row.ProcNum, found);
    }
  return {
    PatNum: screen.PatNum,
    TreatPlan: one ? wholePlan(one, screen.PatNum) : null,
    TreatPlanETag: one ? versionOf(one) : null,
    TreatPlanNumUnassigned: null,
    HasDiscountPlan: screen.DiscountPlanSub !== null,
    Procedures: [...procedures.values()].sort((a, b) => a.ProcNum - b.ProcNum),
    Covers: { PatNums: [screen.PatNum] },
  };
}

// ---- Predeterminations ----

const decision = (ProcNum, PatNum, State, more = {}) => ({
  ProcNum,
  PatNum,
  State,
  Decision: State === "Declined" ? "No" : "Yes",
  DecidedByUserNum: 2,
  DateTDecided: "2026-12-05T10:00:00-08:00",
  ClaimNum: null,
  DateSent: null,
  DateExpected: null,
  DateAnswered: null,
  PlanPays: null,
  PatientPays: null,
  DateLapses: null,
  PayerNotes: null,
  ...more,
});
const answered = { DateSent: "2026-12-06", DateAnswered: "2026-12-10", PlanPays: 660, PatientPays: 340 };
/** What the provider decided, and where it is. */
const decided = new Map([
  [
    912,
    [
      decision(7002, 912, "Waiting"),
      decision(7004, 912, "Answered", { ...answered, ClaimNum: 4466, DateLapses: "2027-06-10" }),
      decision(7006, 912, "Sent", { ClaimNum: 4470, DateSent: "2026-12-18", DateExpected: "2027-01-08" }),
    ],
  ],
  [
    440,
    [
      decision(7001, 440, "Sent", { ClaimNum: 4471, DateSent: day(25) }),
      decision(7003, 440, "Waiting"),
      decision(7005, 440, "Declined"),
      decision(6901, 440, "Lapsed", { ...answered, DateLapses: day(20), PayerNotes: "See letter" }),
    ],
  ],
]);

// ---- Saves ----

let last = 9000;
/** Changes the plans of a patient, as they are now, and gives each that was changed another version. */
function change(screen, run) {
  const plans = structuredClone(screen.TreatPlans);
  const touch = (record) => {
    last += 1;
    record.version = last;
    return record;
  };
  const answer = run(plans, touch);
  memory.set(screen.PatNum, plans);
  return answer;
}

/** The rest of a row after its discount was changed. */
const withDiscount = (row, percent) => {
  const ProcDiscount = cents((row.FeeAmt * percent) / 100);
  const less = ProcDiscount - row.ProcDiscount;
  return {
    ...row,
    ProcDiscount,
    PatAmt: cents(Math.max(0, row.PatAmt - less)),
    PatAmtWithoutMax: cents(Math.max(0, row.PatAmtWithoutMax - less)),
  };
};

/** What answers these addresses. `refuse(status, code, title, more)` makes the error. */
export function treatmentPlanAnswers(patients, refuse) {
  const may = (session, ...permissions) => {
    if (!permissions.some((permission) => session.user.has.includes(permission)))
      throw refuse(403, "permission_denied", "You are not authorized for this.", { Permissions: permissions });
  };
  const patientOf = (session, number) => {
    may(session, "TPModule");
    const patient = patients.find((one) => one.PatNum === Number(number));
    if (!patient) throw refuse(404, "not_found", "There is no such patient.");
    if (patient.PatStatus === "Archived" && !session.user.has.includes("ArchivedPatientSelect"))
      throw refuse(403, "patient_archived", "The patient is archived.", { Permissions: ["ArchivedPatientSelect"] });
    if (patient.PatNum === 917) throw refuse(500, "internal", "Something went wrong in the server.");
    return patient;
  };
  const known = (found) => {
    if (!found) throw refuse(404, "not_found", "There is no such plan.");
    return found;
  };
  const wanted = (query) => Number(query.get("TreatPlanNum") ?? 0);
  const screenNow = (PatNum) => screenOf(known(patients.find((one) => one.PatNum === PatNum)), today, 0);
  const all = () => [912, 440, 914, 915, ...memory.keys()].map(screenNow);
  const ofPlan = (number) =>
    known(all().find((screen) => screen.TreatPlans.some((one) => one.TreatPlanNum === Number(number))));
  const planIn = (plans, number) => known(plans.find((one) => one.TreatPlanNum === Number(number)));
  const isSigned = (one) => one.IsSignedByPatient || one.IsSignedByPractice;
  const unsigned = (one) => {
    if (isSigned(one)) throw refuse(409, "plan_signed", "The plan is signed.");
    return one;
  };
  const unchanged = (record, { request }) => {
    if (request.headers["if-match"] !== versionOf(record))
      throw refuse(412, "precondition_failed", "Changed by somebody else");
    return record;
  };
  /** Of a patient, by the numbers of procedures. */
  const ofProcedures = (numbers) =>
    known(
      all().find((screen) => screen.TreatPlans.some((one) => one.Rows?.some((row) => numbers.includes(row.ProcNum)))),
    );
  const rowsOf = (plans) => {
    const rows = new Map();
    for (const one of plans) for (const row of one.Rows ?? []) rows.set(row.ProcNum, row);
    return rows;
  };
  const stored = (one, PatNum) => ({
    ...wholePlan(one, PatNum),
    ResponsPartyName: one.ResponsPartyName,
    Document: one.DocNum && { DocNum: one.DocNum, Description: "Treatment Plan, 2 pages", IsFileThere: true },
  });
  return [
    [
      /^GET \/api\/v1\/treatplanmodules\/(\d+)$/,
      (session, query, number) => {
        const asOf = query.get("AsOf") ?? today;
        const screen = screenOf(
          patientOf(session, number),
          /^\d{4}-\d\d-\d\d$/.test(asOf) ? asOf : today,
          wanted(query),
        );
        if (wanted(query)) known(screen.TreatPlans.find((one) => one.TreatPlanNum === wanted(query)));
        return screen;
      },
    ],
    [
      /^GET \/api\/v1\/patients\/(\d+)\/TreatPlanEdit$/,
      (session, query, number) =>
        known(editWindow(screenOf(patientOf(session, number), today, wanted(query)), wanted(query))),
    ],
    [
      // Only what the page needs of it: what the tooth chart is drawn from.
      /^POST \/api\/v1\/sheets\/Fill$/,
      (_, { TreatPlanNum }) => {
        if (!TreatPlanNum) return pass;
        const one = planIn(ofPlan(TreatPlanNum).TreatPlans, TreatPlanNum);
        const rows = one.Rows ?? (one.SavedRows ?? []).map((row) => ({ ...row, ToothNum: row.ToothNumTP }));
        const Procedures = rows.map((row) => ({
          ProcNum: row.ProcNum ?? row.ProcNumOrig,
          ProcDate: today,
          CodeNum: row.CodeNum ?? codes.find((code) => code.ProcCode === row.ProcCode)?.CodeNum ?? 0,
          ProcStatus: "TP",
          ToothNum: row.ToothNum ?? "",
          ToothRange: row.ToothRange ?? "",
          Surf: row.Surf ?? "",
          ...{ IsLingualClassV: false, ProvNum: 11, HideGraphics: false },
        }));
        const ToothInitials = ["1", "16", "17", "32"].map((ToothNum) => ({ InitialType: "Missing", ToothNum }));
        return { Sheet: {}, Fields: [], Grids: [], ToothChart: { Procedures, ToothInitials, OrthoHardwares: [] } };
      },
    ],
    [
      /^GET \/api\/v1\/workflow\/predeterminations$/,
      (session, query) => {
        may(session, "TPModule", "AppointmentsModule");
        const Items = decided.get(Number(query.get("PatNum"))) ?? [];
        return { Items, Next: null, ServerDateTime: new Date().toISOString() };
      },
    ],
    [
      /^POST \/api\/v1\/workflow\/predeterminations\/Decide$/,
      (_, __, { given: { PatNum, ProcNums, Decision } }) => {
        const before = decided.get(PatNum) ?? [];
        if (before.some((one) => ProcNums.includes(one.ProcNum) && one.State === "Sent"))
          throw refuse(409, "already_sent", "It is sent already.");
        const Items = ProcNums.map((number) => decision(number, PatNum, Decision === "Yes" ? "Waiting" : "Declined"));
        decided.set(PatNum, [...before.filter((one) => !ProcNums.includes(one.ProcNum)), ...Items]);
        return { Items, Next: null, ServerDateTime: new Date().toISOString() };
      },
    ],
    [
      /^GET \/api\/v1\/treatplans\/(\d+)$/,
      (session, _, number, { answer }) => {
        may(session, "TPModule");
        const { PatNum, TreatPlans } = ofPlan(number);
        const one = planIn(TreatPlans, number);
        answer.setHeader("ETag", versionOf(one));
        return stored(one, PatNum);
      },
    ],
    [
      /^POST \/api\/v1\/treatplans\/Priorities$/,
      (_, __, { given: { PatNum, Priority, Plans } }) =>
        change(screenNow(PatNum), (plans, touch) => {
          for (const { TreatPlanNum, ProcNums } of Plans) {
            const one = unsigned(planIn(plans, TreatPlanNum));
            for (const row of one.Rows ?? []) if (ProcNums.includes(row.ProcNum)) row.Priority = Priority;
            for (const row of one.SavedRows ?? [])
              if (ProcNums.includes(row.ProcNumOrig)) touch(row).Priority = Priority;
            // As the API sends them: by priority.
            one.Rows?.sort((a, b) => (a.Priority ?? 0) - (b.Priority ?? 0));
          }
          return { Changed: true, ActiveTreatPlanNum: null, UnassignedTreatPlanNum: null };
        }),
    ],
    [
      /^POST \/api\/v1\/treatplans\/Synchronize$/,
      () => ({ Changed: false, ActiveTreatPlanNum: null, UnassignedTreatPlanNum: null }),
    ],
    [
      /^POST \/api\/v1\/treatplans$/,
      (_, __, { given }) =>
        change(screenNow(given.PatNum), (plans, touch) => {
          const rows = rowsOf(plans);
          const one = touch(
            plan(last + 1, given.MakeActive ? "Active" : "Inactive", given.Heading, {
              Note: given.Note,
              TPType: given.TPType,
              Rows: given.ProcNums.flatMap((number) => (rows.has(number) ? [{ ...rows.get(number) }] : [])),
            }),
          );
          if (given.MakeActive) for (const other of plans) if (other.TPStatus === "Active") other.TPStatus = "Inactive";
          const at = plans.findIndex((other) => other.TPStatus === "Saved");
          plans.splice(given.MakeActive ? 0 : at < 0 ? plans.length : at, 0, one);
          return stored(one, given.PatNum);
        }),
    ],
    [
      /^POST \/api\/v1\/treatplans\/(\d+)\/Edit$/,
      (_, __, number, extra) => {
        const screen = ofPlan(number);
        return change(screen, (plans, touch) => {
          const { ProcNums, MakeActive, ...words } = extra.given;
          const rows = rowsOf(plans);
          const one = unchanged(planIn(plans, number), extra);
          touch(Object.assign(one, words));
          one.Rows = ProcNums.flatMap(
            (ProcNum) => one.Rows.find((row) => row.ProcNum === ProcNum) ?? [{ ...rows.get(ProcNum), Priority: null }],
          );
          if (MakeActive) {
            for (const other of plans) if (other.TPStatus === "Active") touch(other).TPStatus = "Inactive";
            one.TPStatus = "Active";
            plans.sort((a, b) => (b.TPStatus === "Active") - (a.TPStatus === "Active"));
          }
          return stored(one, screen.PatNum);
        });
      },
    ],
    [
      /^POST \/api\/v1\/treatplans\/(\d+)\/Save$/,
      (session, _, number, { given }) => {
        const screen = ofPlan(number);
        return change(screen, (plans, touch) => {
          const from = planIn(plans, number);
          const rows = from.Rows.filter((row) => given.ProcNums.includes(row.ProcNum)).map((row) =>
            given.WithoutMax
              ? {
                  ...row,
                  PatAmt: row.PatAmtWithoutMax,
                  Coverages: row.Coverages.map((one) => ({ ...one, InsEst: one.BaseEst })),
                }
              : row,
          );
          if (cents(rows.reduce((sum, row) => sum + row.PatAmt, 0)) !== given.ExpectedPatAmt)
            throw refuse(409, "plan_changed", "The amounts have changed.");
          const TreatPlanNum = last + 1;
          const one = touch(
            plan(TreatPlanNum, "Saved", given.Heading, {
              DateTP: today,
              Note: from.Note,
              TPType: from.TPType,
              UserNumPresenter: session.user.UserNum,
            }),
          );
          one.SavedRows = rows.map((row, index) => {
            last += 1;
            return saved(last, TreatPlanNum, screen.PatNum, index, row);
          });
          plans.push(one);
          return stored(one, screen.PatNum);
        });
      },
    ],
    [/^GET \/api\/v1\/procbuttonquicks$/, () => ({ Items: quickButtons, Next: null })],
    [
      /^POST \/api\/v1\/procedurelogs\/Batch$/,
      (session, { PatNum, Picks, Common, Entries }) => {
        may(session, "ChartModule");
        const entries = Entries ?? entriesOf(Picks, codes);
        const Lacking = entries.flatMap((entry, at) => lackingOf(entry, at, codes));
        if (Lacking.length > 0)
          throw refuse(409, "entries_incomplete", "Something lacks", { Entries: entries, Lacking });
        const isBack = ({ ToothNum }) => [1, 2, 3, 4, 5, 12, 13, 14, 15, 16].includes(Number(ToothNum) % 16 || 16);
        const Entry = entries.findIndex((one) => one.CodeNum === 501 && isBack(one) && !one.AutoCode);
        if (Entry >= 0)
          throw refuse(409, "question", "One question", {
            question: {
              code: "auto_code",
              text: "EX011 is the recommended procedure code for this procedure. Change procedure code and fee?",
              choices: ["Yes", "No"].map((value) => ({ value, label: value })),
            },
            CodeNum: 511,
            Entry,
            Entries: entries,
          });
        return change(screenNow(PatNum), (plans, touch) => {
          let active = plans.find((one) => one.TPStatus === "Active");
          if (!active) {
            active = touch(plan(last + 1, "Active", "Active Treatment Plan", { Rows: [] }));
            plans.unshift(active);
          }
          const Items = entries.map(({ CodeNum, AutoCode, ToothNum, ToothRange, Surf, IsLingualClassV }) => {
            last += 1;
            const number = AutoCode === "Yes" ? 11 : CodeNum - 500;
            const row = { Priority: Common.Priority, ToothNum, ToothRange, Surf, IsLingualClassV, DateTP: today };
            active.Rows.push(planned(last, number, { fee: 100 + number * 10, row }));
            return { ProcNum: last, CodeNum: 500 + number };
          });
          return { Items, Warnings: [], PrioritiesAdded: [] };
        });
      },
    ],
    [
      /^POST \/api\/v1\/treatplans\/(\d+)\/Sign$/,
      (_, __, number, extra) => {
        const screen = ofPlan(number);
        return change(screen, (plans, touch) => {
          const one = unchanged(planIn(plans, number), extra);
          const { Patient, Practice, ExpectedPatAmt, NoCopy } = extra.given;
          if (cents(one.SavedRows.reduce((sum, row) => sum + row.PatAmt, 0)) !== ExpectedPatAmt)
            throw refuse(409, "plan_changed", "The amounts have changed.");
          const sign = (box, is, text) => {
            if (box?.Strokes || box?.Digital) one[is] = true;
            if (box?.Clear) one[is] = false;
            if (box?.SignatureText !== undefined) one[text] = box.SignatureText;
          };
          const isNew = Boolean(Patient?.Strokes);
          sign(Patient, "IsSignedByPatient", "SignatureText");
          sign(Practice, "IsSignedByPractice", "SignaturePracticeText");
          touch(one);
          if (one.IsSignedByPatient && !NoCopy)
            Object.assign(one, { DocNum: copyOf(screen.PatNum), IsFileThere: true });
          const others = plans.filter(
            (other) => isNew && other !== one && other.TPStatus === "Saved" && !isSigned(other) && !other.DateTDeclined,
          );
          for (const other of others)
            Object.assign(touch(other), {
              DateTDeclined: new Date().toISOString(),
              TreatPlanNumChosen: one.TreatPlanNum,
            });
          return { DeclinedTreatPlanNums: others.map((other) => other.TreatPlanNum), ChangedTreatPlanNums: [] };
        });
      },
    ],
    [
      /^GET \/api\/v1\/patients\/(\d+)\/InsPlansToChoose$/,
      () => ({
        PatPlans: insurance.map(({ InsSubNum, Ordinal }) => ({ InsSubNum, Ordinal, Relationship: "Self" })),
        InsSubs: insurance.map(({ InsSubNum, PlanNum }, at) => ({
          InsSubNum,
          PlanNum,
          CarrierName: treatmentPlanLists.Carriers[at].CarrierName,
          IsOfPatient: true,
          IsPlanGone: false,
          IsMedical: false,
        })),
      }),
    ],
    [/^POST \/api\/v1\/claims\/FromProcedures$/, () => ({ Claims: [{ ClaimNum: 4480 }], Messages: [], ErrorText: "" })],
    [/^POST \/api\/v1\/audit\/trail\/Printing$/, () => undefined],
    [
      /^PUT \/api\/v1\/treatplans\/(\d+)$/,
      (_, __, number, extra) => {
        const screen = ofPlan(number);
        return change(screen, (plans, touch) => {
          const one = unchanged(planIn(plans, number), extra);
          const { ClearSignatures, ...changed } = extra.given;
          if (ClearSignatures) Object.assign(one, { IsSignedByPatient: false, IsSignedByPractice: false });
          touch(Object.assign(unsigned(one), changed));
          if (!one.DocNum) Object.assign(one, { DocNum: null, IsFileThere: null });
          if (!one.ResponsParty) one.ResponsPartyName = null;
          return stored(one, screen.PatNum);
        });
      },
    ],
    [
      /^DELETE \/api\/v1\/treatplans\/(\d+)$/,
      (_, __, number, extra) =>
        change(ofPlan(number), (plans) => {
          const one = unsigned(unchanged(planIn(plans, number), extra));
          if (one.TPStatus === "Active") throw refuse(409, "active_plan", "It is the active plan.");
          plans.splice(plans.indexOf(one), 1);
        }),
    ],
    [
      /^(PUT|DELETE) \/api\/v1\/proctps\/(\d+)$/,
      (_, __, method, number, extra) => {
        const isHere = (one) => one.SavedRows?.some((row) => row.ProcTPNum === Number(number));
        return change(known(all().find((screen) => screen.TreatPlans.some(isHere))), (plans, touch) => {
          const one = unsigned(plans.find(isHere));
          const row = unchanged(
            one.SavedRows.find((other) => other.ProcTPNum === Number(number)),
            extra,
          );
          if (method === "PUT") return touch(Object.assign(row, extra.given));
          one.SavedRows.splice(one.SavedRows.indexOf(row), 1);
        });
      },
    ],
    [
      /^POST \/api\/v1\/procedurelogs\/Discount$/,
      (_, __, { given: { ProcNums, Percent, Answers } }) =>
        change(ofProcedures(ProcNums), (plans) => {
          const isOne = (row) => ProcNums.includes(row.ProcNum);
          if ([...rowsOf(plans).values()].some((row) => isOne(row) && row.ProcDiscount) && !Answers?.discount_exists)
            throw refuse(409, "question", "One question", {
              question: {
                code: "discount_exists",
                text: "One or more of the selected procedures has a discount value already set. This will overwrite current discount values with a new value. Continue?",
                choices: ["Yes", "No"].map((value) => ({ value, label: value })),
              },
            });
          if (Answers?.discount_exists === "No") throw refuse(409, "cancelled", "Cancelled");
          for (const one of plans)
            if (one.Rows) one.Rows = one.Rows.map((row) => (isOne(row) ? withDiscount(row, Percent) : row));
          return { Items: [], Warnings: [] };
        }),
    ],
    [/^POST \/api\/v1\/procedurelogs\/UpdateFees$/, () => ({ Items: [], Warnings: [] })],
    [
      /^POST \/api\/v1\/procedurelogs\/Remove$/,
      (_, __, { given: { ProcNums } }) =>
        change(ofProcedures(ProcNums), (plans) => {
          for (const one of plans) if (one.Rows) one.Rows = one.Rows.filter((row) => !ProcNums.includes(row.ProcNum));
          return { Deleted: ProcNums, Skipped: [], AptNumsDeleted: [] };
        }),
    ],
  ];
}
