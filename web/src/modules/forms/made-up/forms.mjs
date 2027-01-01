// SPDX-License-Identifier: AGPL-3.0-or-later
// Made-up sheets and eForms for the made-up web server (answers.mjs), which also remember what is saved, until it ends. The people are those
// of dev/people.mjs.

import { people } from "../../../../dev/people.mjs";
import { pass } from "../../../../dev/world.mjs";
import { drExample, moment, muster } from "../../overview/made-up/overview.mjs";
import { layouts } from "./layouts.mjs";

const category = 741;
export const lists = {
  Defs: [
    {
      DefNum: category,
      Category: "ImageCats",
      ItemOrder: 90,
      ItemName: "Forms",
      ItemValue: "FU",
      ItemColor: -1,
      IsHidden: false,
    },
  ],
  Prefs: [{ PrefName: "PatientFormsShowConsent", ValueString: "1" }],
  // The consents are in the treatment plan's made-up part.
  SheetDefs: layouts.map(({ def }) => def).filter(({ SheetType }) => SheetType !== "Consent"),
  SheetFieldDefs: layouts.flatMap(({ def, fields }) => fields.map((one) => ({ ...one, SheetDefNum: def.SheetDefNum }))),
  EFormDefs: [
    { EFormDefNum: 751, FormType: "PatientForm", Description: "Registration and insurance", MaxWidth: 450, RevID: 1 },
    { EFormDefNum: 752, FormType: "PatientForm", Description: "Privacy notice", MaxWidth: 450, RevID: 1 },
  ],
};

const procedure = (ProcNum, ProcDate, ProcStatus, ProcCode, Description, ProcFee, ToothNum = "", Surf = "") => ({
  ProcNum,
  ProcDate,
  ProcStatus,
  IsInProcess: false,
  CodeNum: 9000 + Number(ProcCode.slice(2)),
  ProcCode,
  Description,
  ToothNum,
  Surf,
  IsLingualClassV: false,
  ProcFee,
});
const procedures = {
  912: [
    procedure(7401, "2025-05-20", "C", "EX004", "Sample cleaning", 120),
    procedure(7402, "2025-11-18", "C", "EX004", "Sample cleaning", 120),
    procedure(7403, "2026-05-20", "C", "EX004", "Sample cleaning", 120),
    procedure(7404, "2026-06-18", "TP", "EX001", "Sample filling", 180, "19", "B"),
    procedure(7405, "2026-06-18", "TP", "EX001", "Sample filling", 230, "3", "MO"),
    procedure(7406, "2026-12-17", "TP", "EX003", "Sample build-up", 260, "14"),
    procedure(7407, "2026-12-17", "TP", "EX002", "Sample crown", 1180, "14"),
  ],
};
const appointment = (AptNum, when, ProcDescript, ProvNum) => ({
  AptNum,
  AptStatus: "Scheduled",
  AptDateTime: moment(when),
  NextAptNum: null,
  ProvNum,
  ClinicNum: null,
  Minutes: 60,
  ProcDescript,
  Note: "",
});
const appointments = {
  912: [
    appointment(9101, "2026-12-31T09:00", "Cleaning, exam", muster),
    appointment(9102, "2027-01-12T10:00", "Crown #14", drExample),
  ],
};

/** Some of the sheets that are there at the start. */
export const startNumbers = { signed: 7702, inQueue: 7703, answers: 7705, history: 7706 };

export function formsAnswers(change, refuse) {
  /** By their numbers. The version goes into the ETag. */
  const sheets = new Map();
  const others = new Map();
  let last = 7800;
  const next = () => {
    last += 1;
    return last;
  };

  const personOf = (PatNum) => people.find((one) => one.PatNum === PatNum);
  function filled(PatNum, def, fields, { ProcNums = [], AptNum } = {}) {
    const person = personOf(PatNum);
    const values = {
      ...person,
      nameFL: `${person.FName} ${person.LName}`,
      Birthdate: person.Birthdate.replace(/(\d+)-(\d+)-(\d+)/, "$2/$3/$1"),
      "dateTime.Today": "12/31/2026",
    };
    const visit = (appointments[PatNum] ?? []).find((one) => one.AptNum === AptNum);
    const put = (text) =>
      text
        .replace("[nameFL]", values.nameFL)
        .replace("[apptDateMonthSpelled]", visit ? `January ${Number(visit.AptDateTime.slice(8, 10))}, 2027` : "");
    const own = fields.map((one) => ({
      ...one,
      FieldValue: one.FieldType === "InputField" ? String(values[one.FieldName] ?? "") : put(one.FieldValue),
    }));
    const parameter = (FieldName, FieldValue) => ({
      ...own[0],
      FieldType: "Parameter",
      FieldName,
      FieldValue,
      TabOrder: 0,
    });
    return {
      Sheet: {
        SheetType: def.SheetType,
        PatNum,
        DateTimeSheet: moment("2026-12-31T09:00"),
        FontSize: def.FontSize,
        FontName: def.FontName,
        Width: def.Width,
        Height: def.Height,
        IsLandscape: def.IsLandscape,
        InternalNote: "",
        Description: def.Description,
        ShowInTerminal: 0,
        IsWebForm: false,
        IsMultiPage: def.IsMultiPage,
        IsDeleted: false,
        SheetDefNum: def.SheetDefNum,
        DocNum: null,
        ClinicNum: null,
        HasMobileLayout: false,
        RevID: def.RevID,
        WebFormSheetID: null,
        DateTimeSubmitted: null,
      },
      Fields: [
        ...(ProcNums.length > 0 ? [parameter("ListProcNums", ProcNums.join(","))] : []),
        ...(AptNum ? [parameter("AptNum", String(AptNum))] : []),
        ...own,
      ],
    };
  }
  const gridsOf = ({ Sheet, Fields }) => {
    const chosen = Fields.find((one) => one.FieldType === "Parameter" && one.FieldName === "ListProcNums");
    const numbers = (chosen?.FieldValue ?? "").split(",").map(Number);
    return Fields.filter((one) => one.FieldType === "Grid").map(({ FieldName }) => ({
      FieldName,
      Rows: (procedures[Sheet.PatNum] ?? [])
        .filter((one) => numbers.includes(one.ProcNum))
        .map(({ ProcNum, ProcDate, ProcCode, Description, ToothNum, Surf, ProcFee }) => ({
          ProcNum,
          ProcDate,
          ProcCode,
          Descript: Description,
          ToothNum,
          Surf,
          ...(FieldName === "ProcsWithFee" && { ProcFee }),
        })),
    }));
  };
  const queueOf = (PatNum) =>
    [...sheets.values()].filter(({ Sheet }) => Sheet.PatNum === PatNum && !Sheet.IsDeleted && Sheet.ShowInTerminal > 0);
  const lastInQueue = (PatNum) => Math.max(0, ...queueOf(PatNum).map(({ Sheet }) => Sheet.ShowInTerminal));

  function keep({ Sheet, Fields }, more = {}, SheetNum = next()) {
    const now = moment("2026-12-31T10:00");
    const one = {
      Sheet: { ...Sheet, ...more, SheetNum, DateTSheetEdited: now },
      Fields: Fields.map((field) => ({ ...field, SheetFieldNum: next(), SheetNum })),
      version: 1,
      isImported: false,
    };
    sheets.set(SheetNum, one);
    return one;
  }

  // What is there at the start
  const start = (SheetNum, number, when, more, { isImported = false, said = {}, isSigned = false } = {}) => {
    const { def, fields } = layouts.find((one) => one.def.SheetDefNum === number);
    const { Sheet, Fields } = filled(912, def, fields);
    const answer = (field) => {
      const { FieldType, FieldName, RadioButtonValue, ReportableName, RadioButtonGroup } = field;
      if (FieldType === "SigBox" && isSigned) return { ...field, FieldValue: "0signed", DateTimeSig: moment(when) };
      if (FieldType === "CheckBox" && FieldName !== "misc")
        return said[FieldName] === RadioButtonValue ? { ...field, FieldValue: "X" } : field;
      if (FieldName in said) return { ...field, FieldValue: said[FieldName] };
      if (FieldType === "CheckBox")
        return said[RadioButtonGroup] === ReportableName ? { ...field, FieldValue: "X" } : field;
      return said[ReportableName] && !RadioButtonGroup ? { ...field, FieldValue: said[ReportableName] } : field;
    };
    const one = keep(
      { Sheet, Fields: Fields.map(answer) },
      { DateTimeSheet: moment(when), DateTSheetEdited: moment(when), ...more },
      SheetNum,
    );
    one.isImported = isImported;
  };
  const said = {
    Physician: "Dr. Model",
    "Physician's phone": "555-0199",
    Medications: "sample drops, in the evening",
    Allergies: "made-up pills",
    Care: "Yes",
    Change: "No",
    Premed: "Yes",
    Smoke: "No",
  };
  start(7701, 702, "2019-04-02T10:15", { DateTimeSubmitted: moment("2019-04-02T10:15") }, { isImported: true });
  start(
    startNumbers.signed,
    701,
    "2025-11-18T09:02",
    { DateTimeSubmitted: moment("2025-11-18T09:02") },
    { isImported: true, said, isSigned: true },
  );
  const inKiosk = { ShowInTerminal: 1, InternalNote: "Ask about the drops" };
  start(startNumbers.inQueue, 701, "2026-12-31T09:00", inKiosk, { said });
  start(7704, 71, "2026-12-31T09:00", { ShowInTerminal: 2 });
  const fromHome = { DateTimeSubmitted: moment("2026-12-29T19:48") };
  start(startNumbers.answers, 703, "2026-12-29T19:48", fromHome, {
    said: {
      Email: "ines.demo@example.com",
      WirelessPhone: "503-555-0142",
      HmPhone: "",
      Birthdate: "3/14/1979",
      SSN: "000-12-6789",
      PreferContactMethod: "TextMessage",
      referredFrom: "Carla, a friend",
      ICEName: "Jon Demo",
      ICEPhone: "503 555 0141",
      addressAndHmPhoneIsSameEntireFamily: "X",
      ins1CarrierName: "Made-up Dental",
      ins1SubscriberID: "EX-4711",
    },
  });
  start(startNumbers.history, 704, "2026-12-29T19:52", fromHome, {
    said: {
      "allergy:Made-up pills": "N",
      "allergy:Made-up latex": "Y",
      inputMed1: "Samplium",
      checkMed1: "Y",
      inputMed2: "sample drop",
      "problem:Made-up asthma": "Y",
      "problem:Diabetes": "N",
    },
  });
  const other = (key, row) => others.set(key, row);
  other("e761", {
    PatNum: 912,
    EFormNum: 761,
    DateTime: moment("2026-12-29T19:48"),
    Description: "Registration and insurance",
    DateTEdited: moment("2026-12-29T19:48"),
    DateTimeSubmitted: moment("2026-12-29T19:48"),
    Status: "Filled",
    IsImportDue: true,
  });
  other("e762", {
    PatNum: 912,
    EFormNum: 762,
    DateTime: moment("2025-11-17T18:30"),
    Description: "Privacy notice",
    DateTEdited: moment("2025-11-17T18:30"),
    DateTimeSubmitted: moment("2025-11-17T18:30"),
    Status: "Filled",
    IsImported: true,
  });
  other("d763", {
    PatNum: 912,
    DocNum: 763,
    DateTime: moment("2019-04-02T10:00"),
    Description: "Chart from the last dentist",
    DateTEdited: moment("2019-04-02T10:00"),
    DocCategory: category,
  });

  const listed = ["PatientForm", "MedicalHistory", "Consent"];
  const rowOf = ({ Sheet, isImported }) => ({
    SheetNum: Sheet.SheetNum,
    DateTime: Sheet.DateTimeSheet,
    Description: Sheet.Description,
    DateTEdited: Sheet.DateTSheetEdited,
    DateTimeSubmitted: Sheet.DateTimeSubmitted,
    SheetType: Sheet.SheetType,
    ShowInTerminal: Sheet.ShowInTerminal,
    ...(isImported && { IsImported: true }),
  });
  const tell = (Type, EntityType, EntityNum, PatNum) => change({ Type, EntityType, EntityNum, PatNum });

  const store = {
    sheets,
    keep,
    gridsOf,
    lastInQueue,
    /** An eForm's row in the list; `null`: it is gone. */
    putEForm: (type, { EFormNum, PatNum, ...form }) => {
      if (type === "eform.deleted") others.delete(`e${EFormNum}`);
      else
        others.set(`e${EFormNum}`, {
          PatNum,
          EFormNum,
          DateTime: form.DateTimeShown,
          Description: form.Description,
          DateTEdited: form.DateTimeShown,
          DateTimeSubmitted: form.DateTimeSubmitted ?? null,
          Status: form.Status,
        });
      tell(type, "eform", EFormNum, PatNum);
    },
    /** What becomes of an eForm's row by an import. */
    markEForm: (EFormNum, changes) => {
      const row = others.get(`e${EFormNum}`);
      if (!row) throw refuse(404, "not_found", "There is no such eForm");
      others.set(`e${EFormNum}`, { ...row, ...changes });
      tell("eform.updated", "eform", EFormNum, row.PatNum);
      return row;
    },
    tell: (type, { SheetNum, PatNum }) => tell(type, "sheet", SheetNum, PatNum),
  };
  const answers = {
    "GET /patients/{}/Forms": ({ nums: [PatNum] }) => ({
      PatNum,
      Forms: [
        ...[...sheets.values()]
          .filter(({ Sheet }) => Sheet.PatNum === PatNum && !Sheet.IsDeleted && listed.includes(Sheet.SheetType))
          .map(rowOf),
        ...[...others.values()].filter((one) => one.PatNum === PatNum).map(({ PatNum: _, ...row }) => row),
      ].sort((one, two) => one.DateTime.localeCompare(two.DateTime)),
      Covers: { PatNums: [PatNum] },
    }),
    "GET /patients/{}/RecordsForSheet": ({ nums: [PatNum] }) => ({
      PatNum,
      Procedures: procedures[PatNum] ?? [],
      Appointments: appointments[PatNum] ?? [],
      Covers: { PatNums: [PatNum] },
    }),
    "POST /sheets/Fill": ({ given }) => {
      // The paper of a plan: its module says what is on it.
      if (given.TreatPlanNum) return pass;
      const layout = layouts.find((one) => one.def.SheetDefNum === given.SheetDefNum);
      // Labels and letters that come with the program: the part for letters has them.
      if (given.BuiltIn || !layout) return pass;
      if (!personOf(given.PatNum)) throw refuse(400, "validation", "Not valid");
      const one = filled(given.PatNum, layout.def, layout.fields, given);
      return { ...one, Grids: gridsOf(one) };
    },
    "POST /sheets/SaveNew": ({ given }) => {
      const SheetNums = given.Sheets.map(({ Sheet, Fields, ToKiosk }) => {
        const ShowInTerminal = ToKiosk ? lastInQueue(Sheet.PatNum) + 1 : 0;
        const one = keep({ Sheet, Fields }, { ShowInTerminal });
        tell("sheet.created", "sheet", one.Sheet.SheetNum, Sheet.PatNum);
        return one.Sheet.SheetNum;
      });
      return { SheetNums };
    },
  };
  return { store, answers };
}
