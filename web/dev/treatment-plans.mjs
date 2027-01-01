// SPDX-License-Identifier: AGPL-3.0-or-later
// Made-up answers for Treatment Plan, in the shapes of the API's specification: the lists, the screen, and what its panels read. Codes,
// names and amounts are invented, and the sums of a row are right.
//
//   912  two insurances; an active, an inactive, a declined and a signed plan; a frequency limit that is over next year
//   913  nothing at all
//   914  a discount plan, and an old saved plan from a time with insurance
//   915  many plans and many rows: the first answer leaves most of them out
//   916  treatment without a plan: nothing is in step yet
//   917  the request fails
//   918  deleted by somebody else
//   others  one plan with two procedures, no insurance. Archived ones need a permission

const today = new Date().toLocaleDateString("en-CA", { timeZone: "America/Los_Angeles" });
const year = Number(today.slice(0, 4));
const day = (back) => new Date(Date.parse(`${today}T12:00:00Z`) - back * 86_400_000).toISOString().slice(0, 10);

// ---- Lists ----

const red = -4194304;
const blue = -16744256;
const yellow = -256;
const white = -1;
const defs = [
  [301, "TxPriorities", "1", "", red],
  [302, "TxPriorities", "2", "", blue],
  [303, "TxPriorities", "Next visit", "", yellow],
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

/** Invented codes with invented names. */
const codes = [
  ["EX001", "Sample filling", "SampFil", "Surf"],
  ["EX002", "Sample crown", "SampCr", "Tooth"],
  ["EX003", "Sample build-up", "SampBu", "Tooth"],
  ["EX004", "Sample cleaning", "SampCl", "Mouth"],
  ["EX005", "Sample gum care", "SampGc", "Quad"],
  ["EX006", "Sample partial", "SampPa", "ToothRange"],
  ["EX007", "Sample pictures", "SampPi", "Mouth"],
  ["EX008", "Sample splint", "SampSp", "Arch"],
].map(([ProcCode, Descript, AbbrDesc, TreatArea], index) => ({
  CodeNum: 501 + index,
  ProcCode,
  Descript,
  AbbrDesc,
  TreatArea,
  LaymanTerm: "",
}));

const lists = {
  Carriers: [
    { CarrierNum: 41, CarrierName: "Sample Insurance" },
    { CarrierNum: 42, CarrierName: "Example Mutual" },
  ],
  Clinics: [],
  Defs: defs,
  DisplayFields: [],
  Prefs: [
    ["InsChecksFrequency", "1"],
    ["TreatPlanSortByTooth", "0"],
    ["TreatPlanShowCompleted", "1"],
    ["UseInternationalToothNumbers", "0"],
    ["LanguageAndRegion", "en-US"],
  ].map(([PrefName, ValueString], index) => ({ PrefNum: index + 1, PrefName, ValueString, Comments: "" })),
  ProcedureCodes: codes,
  Programs: [{ ProgramNum: 61, ProgName: "MadeUp", ProgDesc: "Made Up", Enabled: true }],
  Providers: [
    { ProvNum: 11, Abbr: "GRAY" },
    { ProvNum: 12, Abbr: "HYG1" },
  ],
  SheetDefs: [
    { SheetDefNum: 71, Description: "Sample consent", SheetType: "Consent" },
    { SheetDefNum: 72, Description: "Example consent", SheetType: "Consent" },
  ],
  ToolButItems: [{ ToolButItemNum: 81, ProgramNum: 61, ToolBar: "TreatmentPlanModule", ButtonText: "Made Up" }],
  Userods: [
    { UserNum: 1, UserName: "Fran Dummy" },
    { UserNum: 2, UserName: "Dr. Example" },
  ],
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
    Surf: row.Surf,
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

const insurance = [
  { PatPlanNum: 31, Ordinal: 1, InsSubNum: 121, PlanNum: 21, CarrierNum: 41, PlanType: "p" },
  { PatPlanNum: 32, Ordinal: 2, InsSubNum: 122, PlanNum: 22, CarrierNum: 42, PlanType: "" },
];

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
      row: { Priority: 301, ToothNum: "3", Surf: "MO", AptNum: 801, AptStatus: "Scheduled" },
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
      row: { Priority: 303, ProvNum: 12, PlannedAptNum: 802, PreAuthNeed: "Practice" },
    }),
    planned(7006, 6, {
      ...at,
      fee: 1450,
      pri: 0,
      sec: 0,
      discount: 100,
      row: { ToothRange: "20,21,22,23,28", NoBillIns: true, FeeAllowed: null },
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
      ].map(
        (
          [
            FamilyAnnualMax,
            FamilyDeductible,
            AnnualMax,
            Deductible,
            DeductibleRemaining,
            Remaining,
            PendingInsEst,
            InsUsed,
          ],
          index,
        ) => ({
          PatPlanNum: 31 + index,
          FamilyAnnualMax,
          FamilyDeductible,
          AnnualMax,
          Deductible,
          DeductibleRemaining,
          Remaining,
          PendingInsEst,
          InsUsed,
        }),
      ),
      DiscountPlanUsed: null,
    },
    TreatPlans: [
      plan(5530, "Active", "Active Treatment Plan", {
        Note: "Ask for the sample pictures before the crown.\nMornings are best.",
        Rows: rows,
      }),
      plan(5531, "Inactive", "With a splint", { Rows: other }),
      plan(5510, "Saved", "Crown option", {
        DateTP: day(200),
        IsSignedByPatient: true,
        IsSignedByPractice: true,
        DocNum: 9101,
        IsFileThere: true,
        UserNumPresenter: 2,
        Note: "Signed at the visit.",
        SavedRows: [
          saved(8101, 5510, PatNum, 0, buildUp, { IsDone: true }),
          saved(8102, 5510, PatNum, 1, before, { AptNum: 803, AptStatus: "UnschedList" }),
        ],
      }),
      plan(5511, "Saved", "Filling option", {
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

function screenOf(patient, asOf, TreatPlanNum) {
  const { PatNum } = patient;
  const own =
    PatNum === 912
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
  };
  screen.ETags = screen.TreatPlans.map((one) => ({
    Resource: "treatplans",
    Key: one.TreatPlanNum,
    ETag: `"t${one.TreatPlanNum}"`,
  }));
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
  SignatureText: one.IsSignedByPatient ? "Gina Sample" : "",
  SignaturePracticeText: one.IsSignedByPractice ? "Dr. Example" : "",
  DateTSigned: one.IsSignedByPatient ? `${one.DateTP}T10:20:00-08:00` : null,
  DateTPracticeSigned: one.IsSignedByPractice ? `${one.DateTP}T10:25:00-08:00` : null,
  DateTDeclined: one.DateTDeclined,
  TreatPlanNumChosen: one.TreatPlanNumChosen,
});

function editWindow(screen, TreatPlanNum) {
  const current = screen.TreatPlans.filter((one) => one.TPStatus !== "Saved");
  const one = current.find((other) => other.TreatPlanNum === TreatPlanNum);
  if (!one) return undefined;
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
    TreatPlan: wholePlan(one, screen.PatNum),
    TreatPlanETag: `"t${TreatPlanNum}"`,
    TreatPlanNumUnassigned: null,
    HasDiscountPlan: screen.DiscountPlanSub !== null,
    Procedures: [...procedures.values()].sort((a, b) => a.ProcNum - b.ProcNum),
    Covers: { PatNums: [screen.PatNum] },
  };
}

/** What the provider decided. The crown of 912 is undecided; its build-up is on its way, its cleaning declined. */
const decided = (PatNum) =>
  PatNum === 912
    ? [
        [7001, "Sent"],
        [7002, "Sent"],
        [7003, "Waiting"],
        [7005, "Declined"],
      ].map(([ProcNum, State]) => ({
        ProcNum,
        PatNum,
        State,
        Decision: State === "Declined" ? "No" : "Yes",
        DecidedByUserNum: 2,
        DateTDecided: `${day(26)}T10:00:00-08:00`,
        ClaimNum: State === "Sent" ? 4471 : null,
        DateSent: State === "Sent" ? day(25) : null,
        DateExpected: null,
        DateAnswered: null,
        PlanPays: null,
        PatientPays: null,
        DateLapses: null,
        PayerNotes: null,
      }))
    : [];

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
  return [
    [
      /^GET \/api\/v1\/referencedata$/,
      (_, query) => ({
        Items: (query.get("Lists")?.split(",") ?? Object.keys(lists)).map((Name) => ({
          Name,
          Version: "made up",
          Rows: lists[Name] ?? [],
        })),
        ServerDateTime: new Date().toISOString(),
      }),
    ],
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
      /^GET \/api\/v1\/workflow\/predeterminations$/,
      (session, query) => {
        may(session, "TPModule", "AppointmentsModule");
        return { Items: decided(Number(query.get("PatNum"))), Next: null, ServerDateTime: new Date().toISOString() };
      },
    ],
    [
      /^GET \/api\/v1\/treatplans\/(\d+)$/,
      (session, _, number) => {
        may(session, "TPModule");
        for (const PatNum of [912, 914, 915]) {
          const patient = patients.find((one) => one.PatNum === PatNum);
          const one = screenOf(patient, today, 0).TreatPlans.find((other) => other.TreatPlanNum === Number(number));
          if (one)
            return {
              ...wholePlan(one, PatNum),
              ResponsPartyName: null,
              Document: one.DocNum && { DocNum: one.DocNum, Description: "Treatment plan", IsFileThere: true },
            };
        }
        return known(undefined);
      },
    ],
  ];
}
