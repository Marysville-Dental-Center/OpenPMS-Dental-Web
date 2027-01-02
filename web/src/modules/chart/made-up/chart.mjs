// SPDX-License-Identifier: AGPL-3.0-or-later
// Made-up answers for the Chart, in the shapes of the API's specification (getChartModule, getReferenceData, the small pictures). Everybody,
// every code and every note is invented. Whom to look at:
//
//   912  Ines Demo, as in the pictures of the design
//   901  nothing at all                  935  a child with primary teeth
//   920  treatment of every status, group notes, signed and locked notes, plans, pictures, marks of all kinds
//   930  3,000 rows, the older ones behind the first answer
//   911  archived: refused              anybody, as the user "No Rights": refused
//   every other patient                  a few rows

import { allergiesOf, codes, inesDemo, staff, urgentNoteOf } from "../../../../dev/people.mjs";
import { pass } from "../../../../dev/world.mjs";
import { firstHardware, hardwareLists, hardwareRoutes } from "./hardware.mjs";

const day = (date) => {
  const two = (number) => String(number).padStart(2, "0");
  return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;
};
/** So many days from today. */
const from = (days) => {
  const date = new Date();
  date.setDate(date.getDate() + days);
  return day(date);
};
const argb = (color) => (0xff000000 | Number.parseInt(color.slice(1), 16)) >> 0;

// ---- The practice's lists. Providers, priorities and prognoses are those of the other pages ----

const defs = [];
/** [name, color, value], each at its place. */
const category = (Category, first, entries) => {
  entries.forEach(([ItemName, color = "", ItemValue = ""], ItemOrder) => {
    defs.push({
      DefNum: 1000 + first + ItemOrder,
      Category,
      ItemOrder,
      ItemName,
      ItemValue,
      ItemColor: color ? argb(color) : 0,
      IsHidden: false,
      Supp: "",
    });
  });
};
const statusInk = { TP: "#b00000", C: "#0000a0", EC: "#006000", EO: "#00604f", R: "#7a3f00", Cn: "#6a006a" };
category("ProgNoteColors", 100, [
  ["Treatment Plan", statusInk.TP],
  ["Completed", statusInk.C],
  ["Existing Current", statusInk.EC],
  ["Existing Other", statusInk.EO],
  ["Referred", statusInk.R],
  ["Rx", "#4b0082"],
  ["Commlog", "#454545"],
  ["Lab Case", "#5a3a00"],
  ["Appt Today", "#000000"],
  ["Appt Today Ground", "#fff2b3"],
  ["Appt Past", "#303030"],
  ["Appt Past Ground", "#e4e4e4"],
  ["Appt Future", "#003c00"],
  ["Appt Future Ground", "#dff2d8"],
  ["Appt Broken", "#7a0000"],
  ["Appt Broken Ground", "#fbe0dc"],
  ["Appt Planned", "#00346b"],
  ["Appt Planned Ground", "#dcebfa"],
  ["Patient Note", "#3a2a00"],
  ["Patient Note Ground", "#fff8dc"],
  ["Patient Note Done", "#404040"],
  ["Patient Note Done Ground", "#f0eee6"],
  ["Conditions", statusInk.Cn],
]);
category("ChartGraphicColors", 200, [
  ["Dark planned", "#c00000"],
  ["Dark completed", "#0000c0"],
  ["Dark existing current", "#008000"],
  ["Dark existing other", "#006f60"],
  ["Dark referred", "#a05000"],
  ["Light planned", "#ff8080"],
  ["Light completed", "#8080ff"],
  ["Light existing current", "#80c080"],
  ["Light existing other", "#70c0b0"],
  ["Light referred", "#e0b080"],
  ["Background", "#ffffff"],
  ["Text", "#52607a"],
  ["Text selected", "#ffffff"],
  ["Field selected", "#1d5bdb"],
  ["Not used"],
  ["Not used either"],
  ["Dark condition", "#800080"],
  ["Light condition", "#d090d0"],
]);
category("MiscColors", 300, [
  ["Family coverage", "#ffffff"],
  ["Bleeding", "#c00000"],
  ["Suppuration", "#c0a000"],
  ["Chart medical", "#fff4e0"],
  ["Plaque", "#808080"],
  ["Calculus", "#808000"],
  ["Today's procedures", "#fff2b3"],
  ["Commlog of appointments", "#ffffff"],
  ["Referral", "#ffffff"],
  ["Emergency", "#ffffff"],
  ["Restrictions", "#fbe0dc"],
]);
category("Diagnosis", 420, [
  ["Example decay", "", "D"],
  ["Example fracture", "", "F"],
]);
category("AutoNoteCats", 500, [["Crowns and fillings"], ["Cleaning"]]);
category("ProcButtonCats", 480, [["Fillings"], ["Crowns"], ["Cleaning"], ["Findings"]]);
category("BillingTypes", 440, [["Standard"], ["No finance charge"]]);
category("CommLogTypes", 450, [
  ["Misc", "", "MISC"],
  ["Appointment", "", "APPT"],
  ["Phone call", "#6b2f5f"],
]);
category("ImageCats", 460, [["BWs", "", "X"], ["Pano", "", "X"], ["Letters"], ["Photos", "", "XPT"]]);
const defNum = (Category, name) => defs.find((one) => one.Category === Category && one.ItemName === name).DefNum;

/** [code, area, picture, more]. What a code means stands in people.mjs; here are only those that the drawing of teeth needs besides. */
const procedureCodes = [
  ["EX001", "Surf", "FillingDark", { AbbrDesc: "Fil" }],
  ["EX002", "Tooth", "CrownLight", { AbbrDesc: "Cr" }],
  ["EX003", "Tooth", "PostBU"],
  ["EX004", "Mouth", "None"],
  ["EX005", "Tooth", "None"],
  ["EX006", "Surf", "FillingDark"],
  ["EX007", "Mouth", "None"],
  ["EX008", "Arch", "None"],
  ["EX009", "Quad", "None"],
  ["EX010", "Surf", "FillingDark"],
  ["EX011", "Surf", "FillingLight"],
  ["EX012", "Mouth", "None"],
  ["EX020", "Mouth", "None", { Descript: "Sample pictures" }],
  ["EX320", "Tooth", "CrownDark", { Descript: "Sample metal crown" }],
  ["EX330", "Tooth", "BridgeLight", { Descript: "Sample bridge part" }],
  ["EX340", "Tooth", "Veneer", { Descript: "Sample veneer" }],
  ["EX410", "Tooth", "RCT", { Descript: "Sample root canal" }],
  ["EX510", "ToothRange", "DentureLight", { Descript: "Sample denture, some teeth" }],
  ["EX520", "Arch", "DentureLight", { Descript: "Sample denture, one arch" }],
  ["EX610", "Tooth", "Extraction", { Descript: "Sample extraction" }],
  ["EX620", "Tooth", "Implant", { Descript: "Sample implant" }],
  ["EX810", "Tooth", "Sealant", { Descript: "Sample sealant" }],
  ["EX820", "Quad", "SpaceMaintainer", { Descript: "Sample space maintainer" }],
  ["EX830", "Tooth", "RetainedRoot", { Descript: "Sample retained root" }],
  ["EX910", "Tooth", "Text", { Descript: "Watch", PaintText: "W" }],
  ["EX920", "Mouth", "TextBelow", { Descript: "Night guard", PaintText: "Night guard" }],
  ["EX930", "Tooth", "CrownDark", { Descript: "Sample finding", GraphicColor: argb("#b08000") }],
  ["~GRP~", "None", "None", { Descript: "Group Note" }],
].map(([ProcCode, TreatArea, PaintType, more], index) => {
  const Descript = more?.Descript ?? codes.find((one) => one.ProcCode === ProcCode).Descript;
  return {
    // The first eight have the numbers that Treatment Plan gives them.
    CodeNum: index < 12 ? 501 + index : 1500 + index,
    ProcCode,
    AbbrDesc: Descript.replace("Sample ", "").slice(0, 12),
    LaymanTerm: "",
    ProcCat: null,
    TreatArea,
    AreaAlsoToothRange: false,
    PaintType,
    PaintText: "",
    GraphicColor: 0,
    ...more,
    Descript,
  };
});
const codeNum = (code) => procedureCodes.find((one) => one.ProcCode === code).CodeNum;

const objects = ["Appointments", "CommLog", "CommLogFamily", "Tasks", "Email", "LabCases", "Rx", "Sheets"];
const views = [
  ["Everything", ["TP", "C", "EC", "EO", "R", "Cn"], objects, { IsTpCharting: true }],
  ["Treatment", ["TP", "C", "EC", "EO", "R", "Cn"], []],
  ["Planned", ["TP", "Cn"], [], { IsTpCharting: true }],
  ["Talks", [], ["CommLog", "CommLogFamily", "Email", "Tasks"]],
  ["Audit", ["TP", "C", "EC", "EO", "R", "Cn"], objects, { IsAudit: true }],
].map(([Description, ProcStatuses, ObjectTypes, more], ItemOrder) => ({
  ChartViewNum: 41 + ItemOrder,
  Description,
  ItemOrder,
  ProcStatuses,
  ObjectTypes,
  ShowProcNotes: true,
  IsAudit: false,
  SelectedTeethOnly: false,
  DatesShowing: "All",
  IsTpCharting: false,
  ...more,
}));
const field = (ChartViewNum, InternalName, ItemOrder, ColumnWidth = 0, Description = "") => ({
  DisplayFieldNum: ChartViewNum * 100 + ItemOrder,
  InternalName,
  ItemOrder,
  Description,
  ColumnWidth,
  Category: "None",
  ChartViewNum,
});

const buttonNum = (Category, name) => defs.find((one) => one.Category === Category && one.ItemName === name).DefNum;
const button = (Description, category, of) => ({ Description, Category: buttonNum("ProcButtonCats", category), of });
/** With the codes that each of them enters. */
const procButtons = [
  button("Filling", "Fillings", ["EX001"]),
  button("Filling, back tooth", "Fillings", ["EX011"]),
  button("Large filling", "Fillings", ["EX010"]),
  button("Crown", "Crowns", ["EX002"]),
  button("Build-up and crown", "Crowns", ["EX003", "EX002"]),
  button("Exam, cleaning", "Cleaning", ["EX012", "EX004"]),
  button("Deep cleaning", "Cleaning", ["EX009"]),
  button("Finding", "Findings", ["EX930"]),
].map((one, ItemOrder) => ({ ProcButtonNum: 91 + ItemOrder, ItemOrder, IsMultiVisit: false, ...one }));
const quickButtons = [
  ["Sample filling", "EX001"],
  ["Filling, back tooth", "EX011"],
  ["Sample crown", "EX002"],
  ["Sample build-up", "EX003"],
  ["Sample cleaning", "EX004"],
  ["Sample exam", "EX012"],
  ["Watch", "EX910"],
].map(([Description, CodeValue], index) => ({
  ProcButtonQuickNum: 71 + index,
  Description,
  CodeValue,
  Surf: "",
  YPos: Math.floor(index / 3),
  ItemOrder: index % 3,
  IsLabel: false,
}));
const providers = staff
  .filter((one) => one.Is !== "Front desk")
  .map(({ Abbr, FName, LName, Is }, index) => ({
    ProvNum: 121 + index,
    Abbr,
    FName,
    LName,
    ItemOrder: 20 + index,
    IsHidden: false,
    IsSecondary: Is === "Hygienist",
    ProvColor: argb("#ffffff"),
  }));
const provNum = (Abbr) => providers.find((one) => one.Abbr === Abbr).ProvNum;

export const chartLists = {
  ...hardwareLists,
  Providers: providers,
  Automations: [
    {
      AutomationNum: 131,
      Description: "After a crown",
      Autotrigger: "ProcedureComplete",
      ProcCodes: "EX002",
      AutoAction: "PopUp",
      SheetDefNum: null,
      CommType: null,
      MessageContent: "Made-up message: give the leaflet about crowns.",
      AptStatus: "None",
      AppointmentTypeNum: null,
      PatStatus: "Patient",
    },
  ],
  ProcButtons: procButtons.map(({ of, ...one }) => one),
  Defs: defs,
  ProcedureCodes: procedureCodes,
  ChartViews: views,
  DisplayFields: [
    ...["Date", "Time", "Description", "User", "Signed"].map((name, index) => field(44, name, index)),
    ...["Priority", "Date", "Th", "Surf", "Dx", "Description", "Stat", "Prov", "Amount", "Proc Code"].map(
      (name, index) => field(43, name, index, name === "Th" ? 40 : 0, name === "Th" ? "Tooth" : ""),
    ),
  ],
  Userods: [
    { UserNum: 1, UserName: "Fran Dummy", ProvNum: null },
    { UserNum: 2, UserName: "Dr. Example", ProvNum: 1 },
    { UserNum: 3, UserName: "No Rights", ProvNum: null },
  ],
  Pharmacies: [{ PharmacyNum: 1, StoreName: "Example Pharmacy" }],
  Medications: [
    { MedicationNum: 1, MedName: "Examplin", GenericNum: 2, Notes: "" },
    { MedicationNum: 2, MedName: "Samplicol", GenericNum: 2, Notes: "Ask before treatment" },
  ],
  DiseaseDefs: [{ DiseaseDefNum: 1, DiseaseName: "Example condition" }],
  AutoNotes: [
    [
      "Sample crown note",
      '[Prompt:"Completed Procedures"]\nPatient is [Prompt:"Patient is"]. Numbed with [Prompt:"Numbed with"], kept dry with [Prompt:"Kept dry with"]. Shade [Prompt:"Shade"]. Next visit [Prompt:"Next visit"].',
      "Crowns and fillings",
    ],
    ["Sample filling note", 'Filling, shade [Prompt:"Shade"].', "Crowns and fillings"],
    ["Cleaning note", 'Cleaned. Gums [Prompt:"Gums"].', "Cleaning"],
    ["Exam without findings", "Nothing new was found."],
  ].map(([AutoNoteName, MainText, folder], index) => ({
    AutoNoteNum: 161 + index,
    AutoNoteName,
    MainText,
    Category: folder ? defNum("AutoNoteCats", folder) : null,
    ProcCodes: "",
  })),
  AutoNoteControls: [
    ["Patient is", "OneResponse", "well, nothing new\nin pain"],
    ["Numbed with", "OneResponse", "Sample numbing 1\nSample numbing 2\nnothing"],
    ["Kept dry with", "MultiResponse", "Cotton rolls\nSample clamp\nSuction\nDry angle\nNothing"],
    ["Shade", "Text", ""],
    ["Next visit", "OneResponse", "in one week\nin six months\nfor a filling: {Sample filling note}"],
    ["Gums", "OneResponse", "calm\nred in places"],
  ].map(([Descript, ControlType, ControlOptions], index) => ({
    AutoNoteControlNum: 171 + index,
    Descript,
    ControlType,
    ControlLabel: Descript,
    ControlOptions,
  })),
  Referrals: [{ ReferralNum: 1, LName: "Trial", FName: "Gina", MName: "" }],
  Prefs: [
    ["ShowFeatureSuperfamilies", "0"],
    ["EasyHideHospitals", "1"],
    ["EasyHideClinical", "0"],
    ["PracticeIsMedicalOnly", "0"],
    ["OrthoShowInChart", "1"],
    ["AllowSettingProcsComplete", "1"],
    ["AutoResetTPEntryStatus", "1"],
    ["ProcLockingIsAllowed", "1"],
    ["DefaultProcedurePlaceService", "0"],
    ["EasyHidePublicHealth", "1"],
    ["ShowFeatureMedicalInsurance", "1"],
    ["EasyHideMedicaid", "1"],
  ].map(([PrefName, ValueString]) => ({ PrefName, ValueString })),
};

// ---- Rows ----

let last = 100_000;
const procedure = (code, ProcStatus, days, more = {}, row = {}) => {
  last += 1;
  return {
    ObjectType: "Procedure",
    ObjectNum: last,
    Date: from(days),
    ProvNum: 1,
    ...row,
    Procedure: {
      CodeNum: codeNum(code),
      ProcStatus,
      DateTP: from(days - 30),
      DateEntryC: from(days),
      ProcFee: 40 + ((last * 37) % 900),
      UnitQty: 1,
      ETag: `"${last}"`,
      ...more,
    },
  };
};
const other = (ObjectType, days, more = {}) => {
  last += 1;
  return { ObjectType, ObjectNum: last, Date: from(days), ...more };
};
const note = (days, Note, more = {}) => {
  last += 1;
  return { ProcNoteNum: last, EntryDateTime: `${from(days)}T10:12:00`, UserNum: 2, Note, ...more };
};
const ranks = { Appointment: 0, Procedure: 1, Commlog: 2, Task: 2, Email: 3 };
/** By day, and within a day by kind, as the API orders them. */
const inOrder = (rows) =>
  rows.sort(
    (one, two) => one.Date.localeCompare(two.Date) || (ranks[one.ObjectType] ?? 4) - (ranks[two.ObjectType] ?? 4) || 0,
  );

/** As in the pictures of the design, on the fixed days of people.mjs. */
function ines() {
  const today = Date.parse(`${from(0)}T12:00:00Z`);
  const back = (date) => Math.round((Date.parse(`${date}T12:00:00Z`) - today) / 86_400_000);
  const exam = { ProvNum: provNum("EXAM") };
  const hygienist = { ProvNum: provNum("MUST") };
  const [may, september, november, december] = ["2026-05-14", "2026-09-15", "2026-11-12", "2026-12-16"].map(back);
  const worn = { Dx: 331 };
  const fracture = { Dx: 1421 };
  const cleaning = procedure("EX004", "C", november, { ProcFee: 120 }, hygienist);
  const filling3 = procedure(
    "EX001",
    "TP",
    november,
    { ToothNum: "3", Surf: "MO", Priority: 302, ProcFee: 230, ...worn },
    exam,
  );
  const filling19 = procedure(
    "EX001",
    "TP",
    november,
    { ToothNum: "19", Surf: "V", Priority: 302, ProcFee: 180, ...worn },
    exam,
  );
  const buildUp = procedure(
    "EX003",
    "TP",
    november,
    { ToothNum: "14", Priority: 301, ProcFee: 260, ...fracture },
    exam,
  );
  const crown = procedure("EX002", "TP", november, { ToothNum: "14", Priority: 301, ProcFee: 1180, ...fracture }, exam);
  const visit = (at, ProcDescript, AptStatus, number, Time, minutes = 50) => ({
    ...other("Appointment", back(at), {
      Time,
      Appointment: { AptStatus, ProcDescript, Pattern: "X".repeat(minutes / 5) },
    }),
    ObjectNum: number,
  });
  const planning = (AptNum, ProcDescript, rows, Note, scheduled, at) => ({
    AptNum,
    ItemOrder: AptNum,
    Pattern: "X".repeat(12),
    Note,
    ProcDescript,
    Procs: rows.map((row) => ({ ProcNum: row.ObjectNum, ProcStatus: row.Procedure.ProcStatus })),
    Scheduled: {
      AptNum: scheduled,
      AptStatus: "Scheduled",
      AptDateTime: `${from(back(at.slice(0, 10)))}${at.slice(10)}:00`,
    },
  });
  const [last, next] = inesDemo.Visits.slice(-2);
  const { Treatment, MedUrgNote } = {
    Treatment: "Begin at the upper left. Wants to see pictures, not hear words. Crown first, then the fillings.",
    MedUrgNote: "Made-up alert: sits up slowly",
  };
  return {
    ProgressNotes: [
      visit("2026-05-14", "Exam, cleaning, pictures", "Complete", 171, "09:00:00"),
      procedure("EX004", "C", may, { ProcFee: 120 }, hygienist),
      procedure(
        "EX001",
        "C",
        may,
        {
          ToothNum: "18",
          Surf: "O",
          ProcFee: 180,
          ...worn,
          Notes: [note(may, "Made-up note: no pain since. Bite checked.", { IsSigned: true })],
        },
        exam,
      ),
      procedure(
        "EX910",
        "Cn",
        may,
        { ToothNum: "28", ProcFee: 0, Notes: [note(may, "Small line at the edge, look again in autumn.")] },
        exam,
      ),
      procedure("EX010", "C", september, { ToothNum: "19", Surf: "MOD", ProcFee: 290 }, exam),
      procedure("EX320", "EO", back("2019-06-03"), { ToothNum: "31", ProcFee: 0 }, exam),
      procedure("EX410", "C", back("2022-03-08"), { ToothNum: "14", ProcFee: 900 }, exam),
      procedure("EX920", "C", back("2024-02-06"), { ProcFee: 400 }, exam),
      visit("2026-11-12", "Exam, cleaning", "Complete", 172, "10:30:00"),
      cleaning,
      procedure(
        "~GRP~",
        "EC",
        november,
        {
          ProcFee: 0,
          GroupProcNums: [cleaning.ObjectNum],
          Notes: [note(november, "Exam and cleaning in one visit. Gums calmer than in May. Filling on 3 has opened.")],
        },
        exam,
      ),
      filling3,
      filling19,
      buildUp,
      crown,
      procedure("EX004", "TP", november, { ProcFee: 120, Priority: 303 }, hygienist),
      procedure("EX005", "C", december, { ToothNum: "30", ProcFee: 60 }, exam),
      procedure("EX006", "C", december, { ToothNum: "31", Surf: "O", ProcFee: 99.25, IsOnClaim: true }, exam),
      other("Commlog", back("2026-12-18"), {
        Time: "15:10:00",
        UserNum: 1,
        Note: "Asked what the crown will cost her after insurance. Estimate sent.",
        Commlog: { CommType: defNum("CommLogTypes", "Phone call"), CommSource: "User" },
      }),
      other("Task", back("2026-12-21"), {
        UserNum: 1,
        Note: `Ask ${inesDemo.LabCase.Laboratory} when the crown comes`,
        Task: { TaskStatus: "Viewed", TaskListNum: 1, TaskListPath: "Office", AttachmentCount: 0, Notes: [] },
      }),
      visit(last.At.slice(0, 10), last.Was, "Scheduled", 173, "09:00:00", last.Minutes),
      visit(next.At.slice(0, 10), next.Was, "Scheduled", 174, "10:00:00", next.Minutes),
    ],
    PlannedAppts: [
      planning(181, "14 build-up, 14 crown", [buildUp, crown], "Laboratory first", 173, last.At),
      planning(182, "3-MO, 19-B5 fillings", [filling3, filling19], "", 174, next.At),
    ],
    TreatPlans: [
      ["Active", "Active Treatment Plan", [filling3, filling19, buildUp, crown]],
      ["Inactive", "Without the crown", [filling3, filling19]],
    ].map(([TPStatus, Heading, rows], index) => ({
      TreatPlanNum: 191 + index,
      TPStatus,
      Heading,
      Note: "",
      Rows: rows.map((row) => ({ ProcNum: row.ObjectNum, Priority: row.Procedure.Priority })),
    })),
    PatientNote: { Treatment, Medical: "", Service: "", Pronoun: "None" },
    Allergies: [{ AllergyNum: 1, AllergyDefNum: 1, Description: "Made-up pills", Reaction: "Rash" }],
    Problems: [{ DiseaseNum: 1, DiseaseDefNum: 1, PatNote: "" }],
    Medications: [1, 2].map((number) => ({
      MedicationPatNum: number,
      MedicationNum: number,
      PatNote: "",
      MedDescript: "",
      DateStop: null,
    })),
    Insurance: inesDemo.Insurance.map(({ PlanName }, index) => ({
      PatPlan: { PatPlanNum: index + 1, Ordinal: index + 1, IsPending: false },
      InsSub: { InsSubNum: index + 1, PlanNum: index + 1 },
      InsPlan: { PlanNum: index + 1, IsMedical: false },
      Carrier: { CarrierNum: index + 1, CarrierName: PlanName },
    })),
    Images: [
      ["BWs", "Bitewings", november],
      ["Pano", "Panoramic", back("2024-02-06")],
      ["Photos", "Front", november],
    ].map(([name, Description, days], index) => ({
      DocNum: 41 + index,
      DocCategory: defNum("ImageCats", name),
      Description,
      DateCreated: `${from(days)}T10:00:00`,
      ImgType: name === "Photos" ? "Photo" : "Radiograph",
      FileName: `made-up-${index}.jpg`,
      HasSmallPicture: true,
      SmallPictureVersion: `i${index}`,
    })),
    patient: {
      MedUrgNote,
      Premed: true,
      PriProv: provNum("EXAM"),
      SecProv: provNum("MUST"),
      DateFirstVisit: inesDemo.DateFirstVisit,
    },
  };
}

function muchTreatment() {
  const done = (days, text, more) => ({ Notes: [note(days, text, more)] });
  const filling = procedure(
    "EX011",
    "C",
    -400,
    { ToothNum: "14", Surf: "MO", ...done(-400, "Invented note: two surfaces, no complaints.", { IsSigned: true }) },
    { Time: "09:10:00" },
  );
  const cleaning = procedure("EX004", "C", -35, {}, { ProvNum: 3 });
  const checkup = procedure("EX012", "C", -35);
  const pictures = procedure("EX020", "C", -35, {}, { ProvNum: 3 });
  const group = procedure("~GRP~", "EC", -35, {
    ProcFee: 0,
    GroupProcNums: [cleaning.ObjectNum, checkup.ObjectNum, pictures.ObjectNum],
    Notes: [
      note(-34, "Invented group note: checkup, cleaning and pictures in one visit.\nNext visit in six months.", {
        IsSigned: true,
      }),
      note(-35, "Invented group note, first version."),
    ],
  });
  const locked = procedure("~GRP~", "EC", -400, {
    ProcFee: 0,
    IsLocked: true,
    GroupProcNums: [filling.ObjectNum],
    Notes: [note(-400, "Invented locked note of an earlier visit.", { IsSigned: true, UserNum2: 1, IsSigned2: true })],
  });
  const canal = procedure("EX410", "C", -90, {
    ToothNum: "19",
    MultiVisit: { GroupProcMultiVisitNum: 1, IsInProcess: true },
  });
  const crown = procedure("EX002", "TP", 0, {
    ToothNum: "19",
    Priority: 301,
    Dx: 1421,
    Prognosis: 321,
    DateTP: from(-90),
    DateEntryC: from(-90),
    AptNum: 71,
    AptDateTime: `${from(0)}T14:00:00`,
    MultiVisit: { GroupProcMultiVisitNum: 1, IsInProcess: true },
  });
  const planned = [
    crown,
    procedure("EX001", "TP", -35, { ToothNum: "3", Surf: "MOD", Priority: 302, Dx: 1420 }),
    procedure("EX001", "TP", -35, { ToothNum: "12", Surf: "DOV", Priority: 302, Dx: 1420 }),
    procedure("EX340", "TP", -35, { ToothNum: "8", Priority: 304 }),
    procedure("EX009", "TP", -35, { Surf: "LR", Priority: 303 }, { ProvNum: 3 }),
  ];
  const inactive = procedure("EX620", "TPi", -35, { ToothNum: "30" });
  const rows = [
    filling,
    locked,
    cleaning,
    checkup,
    pictures,
    group,
    canal,
    ...planned,
    inactive,
    procedure("EX610", "EO", -3000, { ToothNum: "1" }, { ProvNum: 1 }),
    procedure("EX610", "C", -700, { ToothNum: "30", ...done(-700, "Invented note without a signature.") }),
    procedure("EX330", "EC", -1500, { ToothNum: "4" }),
    procedure("EX330", "EC", -1500, { ToothNum: "5" }),
    procedure("EX330", "EC", -1500, { ToothNum: "6" }),
    procedure("EX320", "EO", -2500, { ToothNum: "31" }),
    procedure("EX001", "EC", -1800, { ToothNum: "18", Surf: "O" }),
    procedure("EX001", "EO", -2600, { ToothNum: "15", Surf: "OL", IsLingualClassV: true }),
    procedure("EX810", "C", -1700, { ToothNum: "20" }),
    procedure("EX003", "C", -95, { ToothNum: "19" }),
    procedure("EX410", "R", -60, { ToothNum: "13" }),
    procedure("EX910", "Cn", -35, { ToothNum: "28" }),
    procedure("EX930", "Cn", -35, { ToothNum: "24", ...done(-35, "Invented finding, to be looked at again.") }),
    procedure("EX920", "C", -200),
    procedure("EX002", "D", -380, { ToothNum: "2", IsLocked: true }),
    procedure("EX001", "D", -300, { ToothNum: "2", Surf: "O" }),
    procedure("EX009", "EC", -900, { Surf: "UL", ToothRange: "" }, { ProvNum: 3 }),
    other("Appointment", -400, {
      Time: "09:00:00",
      Note: "Invented note of the appointment.",
      Appointment: { AptStatus: "Complete", ProcDescript: "14-MO filling", Pattern: "//XXXXXX//" },
    }),
    other("Appointment", -35, {
      Time: "10:30:00",
      Appointment: { AptStatus: "Complete", ProcDescript: "Checkup, cleaning, pictures", Pattern: "XXXXXXXXXXXX" },
    }),
    other("Appointment", -60, {
      Time: "08:00:00",
      Appointment: { AptStatus: "Broken", ProcDescript: "19-crown", Pattern: "XXXXXXXXXXXX" },
    }),
    {
      ...other("Appointment", 0, {
        Time: "14:00:00",
        Appointment: { AptStatus: "Scheduled", ProcDescript: "19-crown", Pattern: "XXXXXXXXXXXX" },
      }),
      ObjectNum: 71,
    },
    other("Appointment", 150, {
      Time: "10:30:00",
      Appointment: { AptStatus: "Scheduled", ProcDescript: "Checkup, cleaning", Pattern: "XXXXXXXXXXXX" },
    }),
    other("Commlog", -61, {
      Time: "16:20:00",
      UserNum: 1,
      Note: "Invented call: asked to move the visit.",
      Commlog: {
        CommType: defNum("CommLogTypes", "Phone call"),
        CommSource: "User",
        DateTimeEnd: `${from(-61)}T16:25:00`,
      },
    }),
    other("Commlog", -36, {
      Time: "07:00:00",
      Note: "Invented reminder that was sent by itself, with a text that goes on and on",
      Commlog: { CommType: defNum("CommLogTypes", "Appointment"), CommSource: "ApptReminder" },
    }),
    other("Commlog", -20, {
      PatNum: 921,
      Time: "11:00:00",
      UserNum: 1,
      Note: "Invented note about another one of the family.",
      Commlog: { CommType: defNum("CommLogTypes", "Misc"), CommSource: "User" },
    }),
    other("Task", -10, {
      UserNum: 1,
      Note: "Invented task: ask the laboratory",
      Task: {
        TaskStatus: "Viewed",
        TaskListNum: 1,
        TaskListPath: "Office/Laboratory",
        AttachmentCount: 1,
        Notes: [{ TaskNoteNum: 1, UserNum: 2, DateTimeNote: `${from(-9)}T09:00:00`, Note: "It comes on Friday." }],
      },
    }),
    other("Email", -12, {
      UserNum: 1,
      Time: "12:00:00",
      Note: "Invented text of an e-mail.",
      Email: { Subject: "Your visit", SentOrReceived: "Sent", HtmlType: "Regular" },
    }),
    other("LabCase", -85, {
      Note: "Invented instructions, shade A2.",
      LabCase: {
        LaboratoryNum: 1,
        LaboratoryName: "Example Laboratory",
        LaboratoryPhone: "(503)555-0120",
        DateTimeDue: `${from(-3)}T12:00:00`,
        DateTimeSent: `${from(-85)}T12:00:00`,
        DateTimeRecd: `${from(-4)}T12:00:00`,
      },
    }),
    other("Rx", -90, {
      ProvNum: 1,
      Note: "Invented: one, three times a day.",
      Rx: { RxType: "Rx", Drug: "Examplin 500", Disp: "20", PharmacyNum: 1 },
    }),
    other("Sheet", -400, { Signed: "Yes", Sheet: { SheetType: "Consent", Description: "Consent, invented" } }),
    other("EForm", -35, { Signed: "Partly", EForm: { Status: "Filled", Description: "History, invented" } }),
    other("ChartLetter", -30, {
      ProvNum: 1,
      UserNum: 2,
      Signed: "Yes",
      ChartLetter: { ChartLetterStatus: "Current", Description: "Invented letter" },
    }),
  ];
  const mark = (InitialType, ToothNum, more = {}) => {
    last += 1;
    return { ToothInitialNum: last, InitialType, ToothNum, Movement: 0, ...more };
  };
  const plan = (TreatPlanNum, TPStatus, Heading, members) => ({
    TreatPlanNum,
    TPStatus,
    Heading,
    Note: "",
    Rows: members.map((row) => ({ ProcNum: row.ObjectNum, Priority: row.Procedure.Priority ?? null })),
  });
  const planning = (AptNum, ProcDescript, Procs, more = {}) => {
    for (const { Procedure } of Procs) Procedure.PlannedAptNum = AptNum;
    return {
      AptNum,
      ItemOrder: AptNum,
      Pattern: "XXXXXXXXXXXX",
      Note: "",
      ProcDescript,
      Procs: Procs.map(({ ObjectNum, Procedure }) => ({ ProcNum: ObjectNum, ProcStatus: Procedure.ProcStatus })),
      ...more,
    };
  };
  return {
    ProgressNotes: rows,
    ToothInitials: [
      mark("Missing", "1"),
      mark("Hidden", "16"),
      mark("Missing", "30"),
      mark("Missing", "5"),
      mark("Rotate", "22", { Movement: 25 }),
      mark("TipM", "18", { Movement: 15 }),
      mark("ShiftO", "17", { Movement: -12 }),
      mark("Drawing", "", { DrawingSegment: "196,140;205,150;214,142;222,151", ColorDraw: argb("#c00000") }),
      mark("Text", "", { DrawText: "250,146;look again", ColorDraw: argb("#000080") }),
    ],
    PlannedAppts: [
      planning(81, "19-crown", [crown], {
        Note: "Invented: with the laboratory's work",
        Scheduled: { AptNum: 71, AptStatus: "Scheduled", AptDateTime: `${from(0)}T14:00:00` },
      }),
      planning(82, "3-MOD, 12-DOB5 fillings", planned.slice(1, 3), {
        Release: {
          ReleaseNum: 1,
          State: "Open",
          Mode: "SelfSchedule",
          WaitingFor: [],
          DateLatest: from(60),
        },
      }),
      planning(83, "Checkup, cleaning", [checkup, cleaning], {
        Scheduled: { AptNum: 72, AptStatus: "Complete", AptDateTime: `${from(-35)}T10:30:00` },
      }),
    ],
    TreatPlans: [
      plan(61, "Active", "Active Treatment Plan", planned),
      plan(62, "Inactive", "Other way: implant", [inactive, planned[1]]),
    ],
    PatientNote: {
      Treatment: "Invented treatment note: begin at the lower left. Shows pictures rather than words.",
      Medical: "Invented summary: nothing that matters here.",
      Service: "",
      Pronoun: "TheyThem",
    },
    Allergies: [{ AllergyNum: 1, AllergyDefNum: 1, Description: "Example pollen", Reaction: "Sneezing" }],
    Problems: [{ DiseaseNum: 1, DiseaseDefNum: 1, PatNote: "since childhood" }],
    Medications: [{ MedicationPatNum: 1, MedicationNum: 1, PatNote: "one a day", MedDescript: "", DateStop: null }],
    PatRestrictions: [{ PatRestrictionNum: 1, PatRestrictType: "ApptSchedule" }],
    RefAttaches: [{ RefAttachNum: 1, ReferralNum: 1, RefType: "RefFrom" }],
    Insurance: [
      ["Example Insurance", false],
      ["Second Insurance", true],
    ].map(([CarrierName, IsPending], index) => ({
      PatPlan: { PatPlanNum: index + 1, Ordinal: index + 1, IsPending },
      InsSub: { InsSubNum: index + 1, PlanNum: index + 1 },
      InsPlan: { PlanNum: index + 1, IsMedical: false },
      Carrier: { CarrierNum: index + 1, CarrierName },
    })),
    Images: [
      ["BWs", "Bitewings, invented", -35, "Radiograph"],
      ["Pano", "Panoramic, invented", -400, "Radiograph"],
      ["Photos", "Front, invented", -400, "Photo"],
      ["Photos", "Upper arch, invented", -35, "Photo"],
      ["Letters", "Letter that the Chart doesn't show", -35, "Document"],
    ].map(([name, Description, days, ImgType], index) => ({
      DocNum: 21 + index,
      DocCategory: defNum("ImageCats", name),
      Description,
      DateCreated: `${from(days)}T10:00:00`,
      ImgType,
      FileName: `invented-${index}.jpg`,
      HasSmallPicture: index !== 3,
      SmallPictureVersion: `v${index}`,
    })),
    patient: {
      CreditType: "A",
      MedUrgNote: "Invented alert: sits up slowly",
      Premed: true,
      DateFirstVisit: from(-3000),
      SecProv: 3,
    },
  };
}

function child() {
  const primary = ["4", "5", "12", "13", "20", "21", "28", "29", "6", "11", "22", "27"];
  return {
    ProgressNotes: [
      procedure("EX012", "C", -20),
      procedure("EX004", "C", -20, {}, { ProvNum: 3 }),
      procedure("EX011", "TP", -20, { ToothNum: "B", Surf: "O" }),
      procedure("EX810", "TP", -20, { ToothNum: "3" }),
      procedure("EX820", "EC", -200, { Surf: "LL" }),
      procedure("EX610", "C", -210, { ToothNum: "K", Notes: [note(-210, "Invented note about a primary tooth.")] }),
    ],
    ToothInitials: [
      ...primary.map((ToothNum, index) => ({ ToothInitialNum: index + 1, InitialType: "Primary", ToothNum })),
      ...["1", "16", "17", "32", "K"].map((ToothNum, index) => ({
        ToothInitialNum: index + 50,
        InitialType: "Missing",
        ToothNum,
      })),
    ],
    PatientNote: { Treatment: "", Medical: "", Service: "", Pronoun: "None" },
  };
}

const words = "Invented note with words that say nothing about anybody and only fill the line".split(" ");
function manyRows() {
  const rows = [];
  for (let index = 0; index < 3000; index++) {
    const days = -Math.floor((index * 5400) / 3000);
    const kind = index % 5;
    const tooth = String((index % 30) + 1);
    const text = words.slice(0, 3 + (index % 12)).join(" ");
    if (kind < 2)
      rows.push(
        procedure(
          ["EX001", "EX012", "EX011", "EX004"][index % 4],
          index % 40 === 0 ? "TP" : "C",
          days,
          {
            ...(index % 2 === 0 && { ToothNum: tooth, Surf: "MO" }),
            ...(days > -1700
              ? index % 3 === 0 && { Notes: [note(days, text, { IsSigned: index % 2 === 0 })] }
              : { IsNoteLeftOut: true }),
          },
          { ProvNum: index % 2 ? 3 : 1 },
        ),
      );
    else if (kind === 2)
      rows.push(
        other("Appointment", days, {
          Time: "10:00:00",
          Appointment: { AptStatus: "Complete", ProcDescript: "Invented visit", Pattern: "XXXXXX" },
        }),
      );
    else
      rows.push(
        other("Commlog", days, {
          Time: "11:30:00",
          UserNum: 1,
          Note: text,
          Commlog: { CommType: defNum("CommLogTypes", "Misc"), CommSource: "User" },
        }),
      );
  }
  return { ProgressNotes: rows, PatientNote: { Treatment: "Invented.", Medical: "", Service: "", Pronoun: "None" } };
}

const fewRows = () => ({
  ProgressNotes: [
    procedure("EX012", "C", -120),
    procedure("EX004", "C", -120, {}, { ProvNum: 3 }),
    procedure("EX001", "TP", -120, { ToothNum: "19", Surf: "O", Priority: 301 }),
  ],
  PatientNote: { Treatment: "", Medical: "", Service: "", Pronoun: "None" },
});

/** Long alerts and many of them, which nobody may miss a word of. */
const warned = () => ({
  ...fewRows(),
  PatientNote: {
    Treatment:
      "Made-up treatment note that is long enough to need several lines, so that one sees how it gives way to the alerts.",
    Medical: "",
    Service: "",
    Pronoun: "None",
  },
  Allergies: ["Made-up pills", "Sample numbing with a rather long name", "Example pollen", "Trial latex"].map(
    (Description, index) => ({ AllergyNum: 10 + index, AllergyDefNum: 1, Description, Reaction: "" }),
  ),
  patient: {
    Premed: true,
    MedUrgNote:
      "Made-up alert: gets dizzy when lying flat, wants to be told before each step, and carries a made-up spray in the left pocket.",
  },
});
/** More than any head of a page can hold. */
const warnedOften = () => {
  const chart = warned();
  return { ...chart, patient: { ...chart.patient, MedUrgNote: `${chart.patient.MedUrgNote} `.repeat(6).trim() } };
};

const made = new Map();
const chartOf = (number) => {
  if (!made.has(number)) {
    const make =
      { 901: () => ({}), 912: ines, 920: muchTreatment, 904: warned, 905: warnedOften, 930: manyRows, 935: child }[
        number
      ] ?? fewRows;
    const chart = make();
    made.set(number, {
      Allergies: allergiesOf(number),
      ...chart,
      ProgressNotes: inOrder(chart.ProgressNotes ?? []),
      OrthoHardwares: firstHardware(number),
    });
  }
  return made.get(number);
};

// ---- Saves ----

const chartWith = (ProcNum) => {
  for (const [PatNum, chart] of made) {
    const row = chart.ProgressNotes.find((one) => one.ObjectType === "Procedure" && one.ObjectNum === Number(ProcNum));
    if (row) return { PatNum, chart, row };
  }
  return undefined;
};
const codeOf = (number) => procedureCodes.find((one) => one.CodeNum === number);

/** What a button, a quick button or a code makes: one entry for each tooth, or one for the mouth. */
function entriesOf(picks) {
  return picks.flatMap((pick, Pick) => {
    const quick = quickButtons.find((one) => one.ProcButtonQuickNum === pick.ProcButtonQuickNum);
    const many = procButtons.find((one) => one.ProcButtonNum === pick.ProcButtonNum);
    const numbers = pick.CodeNum ? [pick.CodeNum] : (quick ? [quick.CodeValue] : many.of).map(codeNum);
    return numbers.flatMap((CodeNum) => {
      const { TreatArea } = codeOf(CodeNum);
      const isTooth = TreatArea === "Tooth" || TreatArea === "Surf";
      const Surf = TreatArea === "Surf" ? (pick.Surfaces ?? "") : isTooth ? "" : (pick.Area ?? "");
      const teeth = isTooth && pick.TeethSelected?.length ? pick.TeethSelected : [""];
      return teeth.map((ToothNum) => ({
        CodeNum,
        ToothNum,
        ToothRange: TreatArea === "ToothRange" ? (pick.TeethSelected ?? []).join(",") : "",
        Surf,
        IsLingualClassV: Boolean(pick.IsLingualClassV),
        Pick,
      }));
    });
  });
}
const kinds = {
  Surf: ["Surf", "Surfaces", ["M", "O", "I", "D", "B", "F", "V", "L"]],
  Quad: ["Surf", "Quadrant", ["UR", "UL", "LL", "LR"]],
  Arch: ["Surf", "Arch", ["U", "L"]],
};
function lackingOf(entry, Entry) {
  const { TreatArea } = codeOf(entry.CodeNum);
  const needsTooth = (TreatArea === "Tooth" || TreatArea === "Surf") && !entry.ToothNum;
  const [Member, Kind, Choices] = kinds[TreatArea] ?? [];
  return [
    ...(needsTooth ? [{ Entry, Member: "ToothNum", Kind: "Tooth", Choices: null, Suggested: null }] : []),
    ...(Member && !entry[Member] ? [{ Entry, Member, Kind, Choices, Suggested: null }] : []),
  ];
}
const isBack = (tooth) => [1, 2, 3, 4, 5, 12, 13, 14, 15, 16].includes(Number(tooth) % 16 || 16);

/** 80 percent of the fee, for everybody who has a made-up insurance. */
const estimateOf = ({ PatNum, ProcNum, fee, NoBillIns = false, ClaimNum = null }) => ({
  ClaimProcNum: 7_000_000 + ProcNum,
  ProcNum,
  PatNum,
  ClaimNum,
  PlanNum: 51,
  InsSubNum: 61,
  Status: ClaimNum ? "NotReceived" : "Estimate",
  NoBillIns,
  Percentage: 80,
  PercentOverride: -1,
  CopayAmt: -1,
  CopayOverride: -1,
  DedEst: 0,
  DedEstOverride: -1,
  DedApplied: 0,
  InsEstTotal: NoBillIns ? 0 : Math.round(fee * 80) / 100,
  InsEstTotalOverride: -1,
  InsPayEst: NoBillIns ? 0 : Math.round(fee * 80) / 100,
  InsPayAmt: 0,
  WriteOff: 0,
  WriteOffEst: -1,
  WriteOffEstOverride: -1,
  EstimateNote: "",
  Remarks: "",
});
const feeOfCode = (CodeNum) => 60 + 35 * (procedureCodes.findIndex((one) => one.CodeNum === CodeNum) + 1);
const isInsured = (PatNum) => Number(PatNum) === 912;

/** All that Edit Procedure shows. */
function procedureWindow({ PatNum, row }) {
  const { Procedure: procedure, ObjectNum: ProcNum } = row;
  const { Notes, IsOnClaim, PreauthClaimNums, GroupProcNums, NoteParts, ...fields } = procedure;
  const ClaimNum = IsOnClaim ? 9001 : null;
  const now = Notes?.[0];
  return {
    ProcNum,
    PatNum,
    Procedure: {
      PatNum,
      ProcNum,
      ProvNum: row.ProvNum,
      ClinicNum: null,
      ProcDate: row.Date,
      Surf: "",
      ToothNum: "",
      ...fields,
    },
    Note: now ? { UserNum2: null, IsSigned: false, IsSigned2: false, ...now } : null,
    AptDateTime: null,
    IsAptGone: false,
    MultiVisit: null,
    InvalidPatPlans: [],
    SubstitutionLinks: [],
    LabProcedures: [],
    PrimaryTeeth: [],
    BodySite: null,
    Materials: { Count: 0, ImplantLots: [] },
    Covers: { PatNums: [Number(PatNum)] },
    PatPlans: isInsured(PatNum) ? [{ PatPlanNum: 71, PatNum, Ordinal: 1, InsSubNum: 61 }] : [],
    InsSubs: isInsured(PatNum) ? [{ InsSubNum: 61, PlanNum: 51, Subscriber: PatNum }] : [],
    InsPlans: isInsured(PatNum) ? [{ PlanNum: 51, GroupName: "Sample PPO", CarrierNum: 41, IsMedical: false }] : [],
    Benefits: [],
    ClaimProcs: isInsured(PatNum)
      ? [estimateOf({ PatNum, ProcNum, fee: fields.ProcFee, NoBillIns: fields.NoBillIns, ClaimNum })]
      : [],
    Claims: ClaimNum ? [{ ClaimNum, PatNum, ClaimStatus: "S", ClaimType: "P", DateSent: from(-3) }] : [],
    PaySplits:
      fields.ProcStatus === "C" && isInsured(PatNum) && ClaimNum
        ? [{ SplitNum: 81, PayNum: 91, ProcNum, SplitAmt: 20, DatePay: from(-10) }]
        : [],
    Payments: [{ PayNum: 91, PayAmt: 45, PayNote: "Made-up card payment", PayDate: from(-10) }],
    Adjustments: [],
    RefAttaches: [],
    OrthoProcLink: null,
  };
}

/** Saves that change what is made up, as long as this server runs. `change` tells everybody. */
function savesOf(refuse, change) {
  const needs = (session, ...permissions) => {
    if (permissions.some((one) => session.user.has.includes(one))) return;
    throw refuse(403, "not_granted", "You are not authorized for this.", { Permissions: permissions });
  };
  const find = (ProcNum) => {
    const found = chartWith(ProcNum);
    if (!found) throw refuse(404, "not_found", "It isn't there any more.");
    return found;
  };
  const touch = ({ PatNum, row }, Type = "procedure.updated") => {
    last += 1;
    if (row?.Procedure?.ETag) row.Procedure.ETag = `"${last}"`;
    change({ Type, Resource: "procedurelogs", Key: row?.ObjectNum ?? 0, PatNum });
  };
  const question = (code, text, more) =>
    refuse(409, "question", "A question", {
      question: {
        code,
        text,
        choices: [
          { value: "Yes", label: "Yes" },
          { value: "No", label: "No" },
        ],
      },
      ...more,
    });
  const markWith = (number) => {
    for (const [PatNum, chart] of made) {
      const mark = chart.ToothInitials?.find((one) => one.ToothInitialNum === Number(number));
      if (mark) return { PatNum, chart, mark };
    }
    throw refuse(404, "not_found", "It isn't there any more.");
  };
  const newest = (row) => row.Procedure.Notes?.[0];
  const write = (found, session, Note) => {
    const { row } = found;
    const now = { ...note(0, Note, { UserNum: session.user.UserNum }), EntryDateTime: `${from(0)}T09:10:00` };
    row.Procedure.Notes = [now, ...(row.Procedure.Notes ?? [])];
    touch(found);
    return now;
  };
  const windowOf = ({ PatNum, chart, row }) => {
    const now = newest(row);
    const ProcNums = row.Procedure.GroupProcNums ?? [];
    return {
      ProcNum: row.ObjectNum,
      PatNum,
      ProcNums,
      ProcDate: row.Date,
      ProvNum: row.ProvNum,
      ClinicNum: null,
      IsLocked: Boolean(row.Procedure.IsLocked),
      Note: now?.Note ?? "",
      ProcNoteNum: now?.ProcNoteNum ?? null,
      UserNum: now?.UserNum ?? null,
      EntryDateTime: now?.EntryDateTime ?? null,
      IsSigned: Boolean(now?.IsSigned),
      UserNum2: now?.UserNum2 ?? null,
      IsSigned2: Boolean(now?.IsSigned2),
      ETag: row.Procedure.ETag,
      ProcStatus: row.Procedure.ProcStatus,
      DateEntryC: row.Procedure.DateEntryC,
      Procedures: chart.ProgressNotes.filter((one) => one.Procedure && ProcNums.includes(one.ObjectNum)).map((one) => ({
        ProcNum: one.ObjectNum,
        ProcStatus: one.Procedure.ProcStatus,
      })),
    };
  };
  const change1 = (number, run) => {
    const found = find(number);
    run(found.row, found);
    touch(found);
    return found.row;
  };
  const viewWith = (number) => {
    const view = views.find((one) => one.ChartViewNum === Number(number));
    if (!view) throw refuse(404, "not_found", "It isn't there any more.");
    return view;
  };
  const columnsOf = (number) => chartLists.DisplayFields.filter((one) => one.ChartViewNum === number);
  const notesOf = (PatNum) => {
    const chart = chartOf(PatNum);
    chart.PatientNote ??= {};
    return chart.PatientNote;
  };
  const changedView = (number) => change({ Type: "chartview.updated", Resource: "chartviews", Key: number });
  return [
    [
      /^GET \/api\/v1\/chartviews\/(\d+)\/Whole$/,
      (_session, _query, number) => ({ ...viewWith(number), DisplayFields: columnsOf(Number(number)) }),
    ],
    [
      /^POST \/api\/v1\/chartviews\/Save$/,
      (session, { DisplayFields = [], ...given }) => {
        needs(session, "ChartViewsEdit");
        last += 1;
        const old = views.find((one) => one.ChartViewNum === given.ChartViewNum);
        const view = Object.assign(old ?? { ChartViewNum: last, ItemOrder: views.length }, given);
        if (!old) views.push(view);
        const others = chartLists.DisplayFields.filter((one) => one.ChartViewNum !== view.ChartViewNum);
        const own = DisplayFields.map((one, ItemOrder) => ({
          ...field(view.ChartViewNum, one.InternalName, ItemOrder),
          ...one,
        }));
        chartLists.DisplayFields = [...others, ...own];
        changedView(view.ChartViewNum);
        return { ...view, DisplayFields: own };
      },
    ],
    [
      /^POST \/api\/v1\/chartviews\/SetOrder$/,
      (session, { ChartViewNums }) => {
        needs(session, "ChartViewsEdit");
        for (const view of views) view.ItemOrder = ChartViewNums.indexOf(view.ChartViewNum);
        changedView(0);
        return { Items: views };
      },
    ],
    [
      /^POST \/api\/v1\/procedurelogs\/Batch$/,
      (session, { PatNum, Picks, Common, Entries, Source }) => {
        // Treatment Plan has its own plans.
        if (Source === "TreatmentPlan") return pass;
        needs(session, Common.ProcStatus === "C" ? "ProcComplCreate" : "ChartModule");
        const entries = Entries ?? entriesOf(Picks);
        const Lacking = entries.flatMap(lackingOf);
        if (Lacking.length > 0)
          throw refuse(409, "entries_incomplete", "Something lacks", { Entries: entries, Lacking });
        const Entry = entries.findIndex(
          (one) => codeOf(one.CodeNum).ProcCode === "EX001" && isBack(one.ToothNum) && !one.AutoCode,
        );
        if (Entry >= 0)
          throw question(
            "auto_code",
            "EX011 is the recommended procedure code for this procedure. Change procedure code and fee?",
            {
              Entry,
              Entries: entries,
              CodeNum: codeNum("EX011"),
            },
          );
        const chart = chartOf(PatNum);
        const Items = entries.map(({ CodeNum, AutoCode, Pick, IsLingualClassV, ...entry }) => {
          const { ProcCode } = codeOf(CodeNum);
          const row = procedure(
            AutoCode === "Yes" ? "EX011" : ProcCode,
            Common.ProcStatus,
            0,
            {
              ...entry,
              IsLingualClassV,
              Priority: Common.Priority,
              Dx: Common.Dx,
              Prognosis: Common.Prognosis,
              DateTP: Common.DateTP ?? from(0),
            },
            { Date: Common.DateTP ?? from(0), ProvNum: provNum("EXAM") },
          );
          chart.ProgressNotes.push(row);
          return { ProcNum: row.ObjectNum, CodeNum: row.Procedure.CodeNum };
        });
        inOrder(chart.ProgressNotes);
        touch({ PatNum }, "procedure.created");
        return { Items, Warnings: [], PrioritiesAdded: [] };
      },
    ],
    [
      /^POST \/api\/v1\/toothinitials\/SetMarks$/,
      (session, { PatNum, ClearTypes = [], Changes = [] }) => {
        needs(session, "ChartModule");
        const chart = chartOf(PatNum);
        let marks = (chart.ToothInitials ?? []).filter((one) => !ClearTypes.includes(one.InitialType));
        for (const { ToothNum, InitialType, Do, Movement = 0 } of Changes) {
          const isIt = (one) => one.InitialType === InitialType && one.ToothNum === ToothNum;
          const now = marks.find(isIt)?.Movement ?? 0;
          marks = marks.filter((one) => !isIt(one));
          const by = Do === "Add" ? now + Movement : Movement;
          const isMovement = !["Missing", "Hidden", "Primary"].includes(InitialType);
          if (Do === "Clear" || (isMovement && by === 0)) continue;
          last += 1;
          marks.push({ ToothInitialNum: last, InitialType, ToothNum, Movement: by });
        }
        chart.ToothInitials = marks;
        touch({ PatNum }, "toothinitial.updated");
        return { Items: marks };
      },
    ],
    [/^GET \/api\/v1\/patientnotes\/(\d+)$/, (_session, _query, number) => notesOf(Number(number))],
    [
      /^PUT \/api\/v1\/patientnotes\/(\d+)$/,
      (session, fields, number) => {
        needs(session, "ChartModule");
        const PatNum = Number(number);
        Object.assign(notesOf(PatNum), fields);
        touch({ PatNum }, "patientnote.updated");
        return notesOf(PatNum);
      },
    ],
    [
      /^POST \/api\/v1\/toothinitials$/,
      (session, { PatNum, ...fields }) => {
        needs(session, "ChartModule");
        last += 1;
        const made1 = { ToothInitialNum: last, PatNum, ...fields };
        const chart = chartOf(PatNum);
        chart.ToothInitials = [...(chart.ToothInitials ?? []), made1];
        touch({ PatNum }, "toothinitial.created");
        return made1;
      },
    ],
    [/^GET \/api\/v1\/toothinitials\/(\d+)$/, (_session, _query, number) => markWith(number).mark],
    [
      /^PUT \/api\/v1\/toothinitials\/(\d+)$/,
      (session, fields, number) => {
        needs(session, "ChartModule");
        const { PatNum, mark } = markWith(number);
        Object.assign(mark, fields);
        touch({ PatNum }, "toothinitial.updated");
        return mark;
      },
    ],
    [
      /^DELETE \/api\/v1\/toothinitials\/(\d+)$/,
      (session, _body, number) => {
        needs(session, "ChartModule");
        const { PatNum, chart, mark } = markWith(number);
        chart.ToothInitials = chart.ToothInitials.filter((one) => one !== mark);
        touch({ PatNum }, "toothinitial.deleted");
        return undefined;
      },
    ],
    [
      /^POST \/api\/v1\/appointments\/Planned$/,
      (session, { PatNum, ProcNums, Note = "" }) => {
        needs(session, "AppointmentCreate");
        last += 1;
        const rows = ProcNums.map((number) => find(number).row);
        for (const row of rows) row.Procedure.PlannedAptNum = last;
        const chart = chartOf(PatNum);
        chart.PlannedAppts = [
          ...(chart.PlannedAppts ?? []),
          {
            AptNum: last,
            ItemOrder: last,
            Pattern: "X".repeat(6 * rows.length),
            Note,
            ProcDescript: rows
              .map((row) => `${row.Procedure.ToothNum ?? ""} ${codeOf(row.Procedure.CodeNum).AbbrDesc}`.trim())
              .join(", "),
            Procs: rows.map((row) => ({ ProcNum: row.ObjectNum, ProcStatus: "TP" })),
          },
        ];
        touch({ PatNum }, "appointment.created");
        return { AptNum: last, PatNum, AptStatus: "Planned" };
      },
    ],
    [
      /^POST \/api\/v1\/appointments\/Planned\/Reorder$/,
      (session, { PatNum, AptNums }) => {
        needs(session, "ChartModule");
        const chart = chartOf(PatNum);
        chart.PlannedAppts = AptNums.map((AptNum, index) => ({
          ...chart.PlannedAppts.find((one) => one.AptNum === AptNum),
          ItemOrder: index + 1,
        }));
        touch({ PatNum }, "appointment.updated");
        return undefined;
      },
    ],
    [
      /^POST \/api\/v1\/appointments\/Planned\/Done$/,
      (session, { PatNum, IsDone }) => {
        needs(session, "ChartModule");
        const chart = chartOf(PatNum);
        const AptNums = IsDone ? (chart.PlannedAppts ?? []).map((one) => one.AptNum) : [];
        if (IsDone) chart.PlannedAppts = [];
        chart.patient = { ...chart.patient, PlannedIsDone: IsDone };
        touch({ PatNum }, "appointment.deleted");
        return { AptNums };
      },
    ],
    [
      /^POST \/api\/v1\/appointments\/Remove$/,
      (session, { AptNums, Source }) => {
        // Those of the book are deleted there.
        if (Source !== "Chart") return pass;
        needs(session, "AppointmentDelete");
        for (const [PatNum, chart] of made) {
          if (!chart.PlannedAppts?.some((one) => AptNums.includes(one.AptNum))) continue;
          chart.PlannedAppts = chart.PlannedAppts.filter((one) => !AptNums.includes(one.AptNum));
          touch({ PatNum }, "appointment.deleted");
        }
        return { AptNums, ProcNumsCompleted: [] };
      },
    ],
    [
      /^POST \/api\/v1\/procedurelogs\/ChangeStatus$/,
      (session, { ProcNums, ProcStatus, ProcDate }) => {
        needs(session, "ProcComplCreate");
        for (const number of ProcNums)
          change1(number, (row) => {
            row.Procedure.ProcStatus = ProcStatus;
            row.Date = ProcDate ?? from(0);
          });
        return {
          Items: ProcNums.map((ProcNum) => ({ ProcNum, CodeNum: find(ProcNum).row.Procedure.CodeNum })),
          Warnings: [],
        };
      },
    ],
    [
      /^POST \/api\/v1\/procedurelogs\/Remove$/,
      (session, { ProcNums }) => {
        // Those of Treatment Plan are deleted there.
        if (!ProcNums.some(chartWith)) return pass;
        needs(session, "ProcDelete");
        const isDone = (number) => find(number).row.Procedure.ProcStatus !== "TP";
        const Deleted = ProcNums.filter((number) => !isDone(number));
        for (const number of Deleted)
          change1(number, (row) => {
            row.Procedure.ProcStatus = "D";
          });
        return {
          Deleted,
          Skipped: ProcNums.filter(isDone)
            .filter((number) => !Deleted.includes(number))
            .map((ProcNum) => ({ ProcNum, Reason: "Completed", Detail: "" })),
          AptNumsDeleted: [],
        };
      },
    ],
    [
      /^POST \/api\/v1\/procedurelogs\/EditAll$/,
      (session, { ProcNums, ProcDate, ProvNum }) => {
        needs(session, "ProcCompleteEdit");
        for (const number of ProcNums)
          change1(number, (row) => Object.assign(row, ProcDate && { Date: ProcDate }, ProvNum && { ProvNum }));
        return { Items: ProcNums.map((ProcNum) => ({ ProcNum })), Warnings: [] };
      },
    ],
    [
      /^POST \/api\/v1\/procedurelogs\/(\d+)\/Note$/,
      (session, { Note, AppendNote, ProcNoteNumSeen, MergeChoice, NoteMerged, ConfirmSignaturesCleared }, number) => {
        needs(session, "ProcedureNoteUser", "ProcedureNoteFull");
        const found = find(number);
        const now = newest(found.row);
        if (!MergeChoice && (now?.ProcNoteNum ?? 0) !== ProcNoteNumSeen)
          throw question("note_merge", "Another user saved a newer note.");
        if (MergeChoice === "KeepTheirs") return { Saved: false, ProcNote: now };
        if (now?.IsSigned && now.UserNum !== session.user.UserNum && !ConfirmSignaturesCleared)
          throw question("signature_cleared", "Saving removes another user's signature.");
        const text = AppendNote
          ? `${now?.Note ?? ""}\r\n${from(0)} 9:10 AM ${session.user.UserName}: ${Note}`
          : (NoteMerged ?? Note);
        return { Saved: true, ProcNote: write(found, session, text) };
      },
    ],
    [/^GET \/api\/v1\/procedurelogs\/(\d+)\/EditData$/, (_session, _query, number) => procedureWindow(find(number))],
    [
      /^GET \/api\/v1\/procedurelogs\/Amounts$/,
      (_session, query) => {
        const PatNum = Number(query.get("PatNum"));
        const numbers = query
          .getAll("ProcNums")
          .flatMap((one) => one.split(","))
          .map(Number);
        const Items = numbers.map((ProcNum) => {
          const { ProcFee = 0, CodeNum, ProcStatus } = find(ProcNum).row.Procedure;
          const InsEst = isInsured(PatNum) ? Math.round(ProcFee * 80) / 100 : 0;
          return {
            ProcNum,
            CodeNum,
            ProcStatus,
            Fee: ProcFee,
            Discount: 0,
            InsEst,
            InsPaid: 0,
            WriteOff: 0,
            PatPortion: ProcFee - InsEst,
          };
        });
        return { PatNum, Items, Totals: {} };
      },
    ],
    [
      /^POST \/api\/v1\/claimprocs\/Preview$/,
      (_session, { PatNum, Procedures }) => ({
        Items: Procedures.map(({ ProcNum, Procedure }, ProcIndex) => {
          const before = ProcNum ? find(ProcNum).row.Procedure : {};
          const { CodeNum, ProcFee, NoBillIns } = { ...before, ...Procedure };
          const fee = ProcFee ?? feeOfCode(CodeNum);
          return {
            ProcIndex,
            ProcNum: ProcNum ?? null,
            ScheduledFee: feeOfCode(CodeNum),
            ClaimProcs: isInsured(PatNum) ? [estimateOf({ PatNum, ProcNum: ProcNum ?? 0, fee, NoBillIns })] : [],
          };
        }),
      }),
    ],
    [
      /^POST \/api\/v1\/procedurelogs\/(\d+)\/Save$/,
      (session, { Procedure = {}, NoBillIns, IsLocked, Answers = {} }, number) => {
        const { Procedure: before } = find(number).row;
        if (before.ProcStatus === "C") needs(session, "ProcCompleteEdit");
        if (Procedure.ProcStatus === "C") needs(session, "ProcComplCreate");
        if (Procedure.ProvNum && !Answers.provider_fee)
          throw question(
            "provider_fee",
            "The procedure's newly selected provider will change the fee. Would you like to update the procedure's fee?",
          );
        const row = change1(number, (one) => {
          const { ProcDate, ProvNum, ...fields } = Procedure;
          Object.assign(one, ProcDate && { Date: ProcDate }, ProvNum && { ProvNum });
          Object.assign(one.Procedure, fields, NoBillIns !== undefined && { NoBillIns }, IsLocked && { IsLocked });
        });
        return { ProcNum: row.ObjectNum, ...row.Procedure };
      },
    ],
    [
      /^POST \/api\/v1\/procedurelogs\/(\d+)\/Invalidate$/,
      (session, _body, number) => {
        needs(session, "ProcCompleteStatusEdit");
        change1(number, (row) => {
          row.Procedure.ProcStatus = "D";
        });
        return undefined;
      },
    ],
    [
      /^DELETE \/api\/v1\/procedurelogs\/(\d+)$/,
      (session, _body, number) => {
        needs(session, "ProcDelete");
        change1(number, (row) => {
          row.Procedure.ProcStatus = "D";
        });
        return undefined;
      },
    ],
    [/^GET \/api\/v1\/procedurelogs\/(\d+)\/GroupNote$/, (_session, _query, number) => windowOf(find(number))],
    [
      /^POST \/api\/v1\/procedurelogs\/SignNotes$/,
      (session, { ProcNums }) => {
        needs(session, "ProcedureNoteUser", "ProcedureNoteFull");
        const Signed = ProcNums.map((number) => {
          const found = find(number);
          write(found, session, newest(found.row).Note);
          return Object.assign(newest(found.row), { IsSigned: true });
        });
        return { Signed, Skipped: [] };
      },
    ],
    [
      /^POST \/api\/v1\/procedurelogs\/GroupNote$/,
      (session, { PatNum, ProcNums = [], Note, ProcDate, ProvNum, IsLocked }) => {
        needs(session, "ProcedureNoteUser", "ProcedureNoteFull");
        const row = procedure(
          "~GRP~",
          "EC",
          0,
          { ProcFee: 0, GroupProcNums: ProcNums, IsLocked },
          { Date: ProcDate ?? from(0), ProvNum: ProvNum ?? provNum("EXAM") },
        );
        const chart = chartOf(PatNum);
        chart.ProgressNotes.push(row);
        inOrder(chart.ProgressNotes);
        write({ PatNum, chart, row }, session, Note ?? "Made-up default note.");
        return windowOf({ PatNum, chart, row });
      },
    ],
    [
      /^POST \/api\/v1\/procedurelogs\/(\d+)\/GroupNote$/,
      (session, { Note, NoteMerged, ProcDate, ProvNum, ProcNums, IsLocked, Signature, Signature2 }, number) => {
        needs(session, "ProcedureNoteUser", "ProcedureNoteFull");
        const found = find(number);
        Object.assign(found.row, ProcDate && { Date: ProcDate }, ProvNum && { ProvNum });
        Object.assign(found.row.Procedure, ProcNums && { GroupProcNums: ProcNums }, IsLocked && { IsLocked });
        const before = newest(found.row);
        if (Note !== undefined || Signature || Signature2)
          write(found, session, NoteMerged ?? Note ?? before?.Note ?? "");
        else touch(found);
        // A signature that isn't made again stays with the same text.
        const isSame = Note === undefined || Note === before?.Note;
        if (before && isSame && newest(found.row) !== before)
          Object.assign(newest(found.row), {
            UserNum: Signature ? session.user.UserNum : before.UserNum,
            IsSigned: Signature ? Signature.Strokes.length > 0 : before.IsSigned,
            UserNum2: Signature2 ? session.user.UserNum : before.UserNum2,
            IsSigned2: Signature2 ? Signature2.Strokes.length > 0 : before.IsSigned2,
          });
        return windowOf(found);
      },
    ],
    [
      /^DELETE \/api\/v1\/procedurelogs\/(\d+)\/GroupNote$/,
      (session, _body, number) => {
        needs(session, "ProcDelete");
        change1(number, (row) => {
          row.Procedure.ProcStatus = "D";
        });
        return undefined;
      },
    ],
  ];
}

/** The rows of these days, and notes apart where the rest of them is asked for. */
function part(rows, before) {
  const isProcedure = (row) => row.ObjectType === "Procedure";
  const others = rows.filter((row) => !isProcedure(row) && (!before || row.Date < before));
  const limit = others.length > 1000 ? others.at(-1000).Date : null;
  const ProgressNotes = rows.filter((row) =>
    isProcedure(row) ? !before : (!before || row.Date < before) && (!limit || row.Date >= limit),
  );
  const ProcNotes = before
    ? rows
        .filter((row) => row.Procedure?.IsNoteLeftOut && row.Date < before && (!limit || row.Date >= limit))
        .map((row) => ({ ProcNum: row.ObjectNum, Notes: [note(0, "Invented note that came later.")] }))
    : undefined;
  return { ProgressNotes, NotesNext: limit, ...(ProcNotes && { ProcNotes }) };
}

/** Which member of the answer is asked for by which part. */
const members = {
  ToothChart: { ToothInitials: [] },
  PlannedAppts: { PlannedAppts: [] },
  Appointments: { Appointments: [] },
  Ortho: { OrthoHardwares: [] },
  PatientNote: { PatientNote: { Treatment: "", Medical: "", Service: "", Pronoun: "None" } },
  PatRestrictions: { PatRestrictions: [] },
  Referrals: { RefAttaches: [] },
  PayorType: { PayorType: null },
  Discharge: { DischargeDate: null },
  Allergies: { Allergies: [] },
  Problems: { Problems: [] },
  Medications: { Medications: [] },
  TreatPlans: { TreatPlans: [] },
  Images: { Images: [] },
  Buttons: { ProcButtonQuicks: quickButtons },
  PatFields: { PatFields: [] },
};

const picture = (number) => `<svg xmlns="http://www.w3.org/2000/svg" width="120" height="90" viewBox="0 0 120 90">
  <rect width="120" height="90" fill="#202428"/>
  ${Array.from({ length: 6 }, (_, at) => `<ellipse cx="${15 + at * 18}" cy="${38 + ((at * number) % 7)}" rx="8" ry="20" fill="#${at % 2 ? "9aa3ab" : "c5ccd2"}"/>`).join("")}
</svg>`;

/** [address, answer(session, query, number in the address)], for dev/pretend.mjs. */
export function chartAnswers(patients, refuse, file, change, today) {
  return [
    [
      /^GET \/api\/v1\/automations\/ToRun$/,
      (_session, query) => ({
        Items: chartLists.Automations.filter(
          (one) =>
            one.Autotrigger === query.get("Trigger") && query.get("ProcCodes")?.split(",").includes(one.ProcCodes),
        ).map(({ AutomationNum }) => ({ AutomationNum, ReferralNum: null })),
      }),
    ],
    ...savesOf(refuse, change),
    ...hardwareRoutes({
      today,
      hardwareOf: (PatNum) => chartOf(PatNum).OrthoHardwares,
      all: () => [...made.values()].flatMap((chart) => chart.OrthoHardwares),
      refuse,
      change,
    }),
    [
      /^GET \/api\/v1\/chartmodules\/(\d+)$/,
      async (session, query, number) => {
        const PatNum = Number(number);
        const patient = patients.find((one) => one.PatNum === PatNum);
        if (!session.user.has.includes("ChartModule"))
          throw refuse(403, "not_granted", "You are not authorized for this.", { Permissions: ["ChartModule"] });
        if (!patient) throw refuse(404, "not_found", "Not found");
        if (patient.PatStatus === "Archived" && !session.user.has.includes("ArchivedPatientSelect"))
          throw refuse(403, "patient_archived", "The patient is archived.", { Permissions: ["ArchivedPatientSelect"] });
        const { patient: more, ProgressNotes, Insurance, ...chart } = chartOf(PatNum);
        // Each crown that is completed has a before and after that is ready.
        if (query.get("Parts") === "BeforeAndAfter")
          return {
            PatNum,
            BeforeAndAfter: ProgressNotes.filter((row) => row.Procedure?.ProcStatus === "C")
              .slice(0, 2)
              .map(({ ObjectNum }, at) => ({
                ProcNum: ObjectNum,
                ComparisonNums: at === 0 ? [41, 42] : [],
                ...(at === 0 && { State: "Ready", IsShared: false }),
                Missing: at === 0 ? null : "Before",
              })),
          };
        const before = query.get("NotesBefore");
        const isAudit = query.get("Audit") === "true";
        // So that one sees what stands there meanwhile.
        if (before) await new Promise((done) => setTimeout(done, 1200));
        const rows = ProgressNotes.filter(
          (row) => isAudit || row.Procedure?.ProcStatus !== "D" || row.Procedure.IsLocked,
        );
        const parts = (query.get("Parts") ?? "").split(",");
        const asked = before ? {} : Object.assign({}, ...parts.map((name) => members[name]));
        for (const name of Object.keys(asked)) asked[name] = chart[name] ?? asked[name];
        const shown = { ...patient, PriProv: 1, BillingType: 1440, ...more };
        // As for somebody who may not see birth dates.
        delete shown.Birthdate;
        return {
          PatNum,
          Family: { Guarantor: PatNum, Members: [shown, ...patients.filter((one) => one.PatNum === PatNum + 1)] },
          MemberFacts: [{ PatNum, AgeYears: patient.Age, AgeMonths: 5, IsMerged: false }],
          OtherPatients: [],
          ...part(rows, before),
          ...asked,
          ...(parts.includes("Insurance") && !before && { Insurance: [{ PatNum, Items: Insurance ?? [] }] }),
          ETags: [],
          Covers: { PatNums: [PatNum] },
        };
      },
    ],
    [
      /^GET \/api\/v1\/chartmodules\/(\d+)\/HealthHistory$/,
      (_session, _query, number) => {
        const PatNum = Number(number);
        const { patient = {}, Allergies = [] } = chartOf(PatNum);
        return {
          PatNum,
          Premed: patient.Premed ?? false,
          MedUrgNote: patient.MedUrgNote ?? urgentNoteOf(PatNum),
          Medical: "",
          Allergies: Allergies.map(({ Description, ...Allergy }) => ({
            Allergy: { ...Allergy, PatNum, StatusIsActive: true },
            AllergyDef: { AllergyDefNum: 1, Description },
          })),
          Problems: [],
          Medications: [],
          LastReviewed: null,
        };
      },
    ],
    [/^GET \/api\/v1\/documents\/(\d+)\/Thumbnail$/, (_, __, number) => file("image/svg+xml", picture(Number(number)))],
  ];
}
