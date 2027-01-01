// SPDX-License-Identifier: AGPL-3.0-or-later
// The ortho chart for the made-up web server (dev/world.mjs): the tabs and fields of a made-up practice, seven visits of Leo Demo, and the
// chart of Ines Demo, which somebody else has open. Its hardware is with the Chart's answers.
import { needs, pass, refuse, routes } from "../../../../dev/world.mjs";

const fields = [
  ["Provider", { InternalName: "Provider", ColumnWidth: 70 }],
  ["Upper Wire", { ColumnWidth: 90 }],
  ["Lower Wire", { ColumnWidth: 90 }],
  ["Elastics", { ColumnWidth: 120 }],
  ["Hygiene", { ColumnWidth: 90, PickList: "Good\r\nFair\r\nPoor" }],
  ["Visit Note", { ColumnWidth: 200, DescriptionOverride: "Note" }],
  ["Signature", { InternalName: "Signature", ColumnWidth: 90 }],
  ["Photos", { ColumnWidth: 120 }],
  ["Models", { ColumnWidth: 120 }],
  ["Record Note", { ColumnWidth: 220, DescriptionOverride: "Note" }],
  ["Thumb", { ColumnWidth: 120, PickList: "Never\r\nAt night\r\nOften" }],
  ["Habit Note", { ColumnWidth: 260, DescriptionOverride: "Note" }],
].map(([Description, more], ItemOrder) => ({
  DisplayFieldNum: 9401 + ItemOrder,
  InternalName: "",
  ItemOrder,
  Description,
  Category: "OrthoChart",
  ChartViewNum: 0,
  PickList: "",
  DescriptionOverride: "",
  ...more,
}));
const tabs = [
  ["Visits", ["Provider", "Upper Wire", "Lower Wire", "Elastics", "Hygiene", "Visit Note", "Signature"]],
  ["Records", ["Photos", "Models", "Record Note"]],
  ["Habits", ["Thumb", "Habit Note"]],
];
export const lists = {
  Prefs: [{ PrefName: "OrthoCaseInfoInOrthoChart", ValueString: "1" }],
  DisplayFields: fields,
  OrthoChartTabs: tabs.map(([TabName], ItemOrder) => ({
    OrthoChartTabNum: 9501 + ItemOrder,
    TabName,
    ItemOrder,
    IsHidden: false,
  })),
  OrthoChartTabLinks: tabs.flatMap(([, names], tab) =>
    names.map((name, ItemOrder) => ({
      OrthoChartTabLinkNum: 9600 + tab * 20 + ItemOrder,
      ItemOrder,
      OrthoChartTabNum: 9501 + tab,
      DisplayFieldNum: fields.find((one) => one.Description === name).DisplayFieldNum,
      ColumnWidthOverride: 0,
    })),
  ),
};
export const rights = ["OrthoChartEditFull", "OrthoChartEditUser"];
export const without = { "Fran Dummy": ["OrthoChartEditFull"] };
export const looks = ["/patients/913/ortho", "/patients/913/ortho?tab=0", "/patients/912/ortho"];

let last = 9700;
const row = (PatNum, day, values, more = {}) => {
  last += 1;
  const OrthoChartRowNum = last;
  const Cells = Object.entries(values).map(([FieldName, FieldValue]) => {
    last += 1;
    return { OrthoChartNum: last, FieldName, FieldValue, OrthoChartRowNum };
  });
  return {
    OrthoChartRowNum,
    PatNum,
    DateTimeService: `${day}T00:00:00`,
    UserNum: 2,
    ProvNum: 1,
    Signature: "",
    ...more,
    Cells,
  };
};
const isSigned = { Signature: "0:made-up" };
const visit = (day, upper, lower, elastics, hygiene, note, more = {}) =>
  row(
    913,
    day,
    Object.fromEntries(
      Object.entries({
        "Upper Wire": upper,
        "Lower Wire": lower,
        Elastics: elastics,
        Hygiene: hygiene,
        "Visit Note": note,
        ...more,
      }).filter(([, value]) => value),
    ),
    isSigned,
  );

export const begin = ({ patients, today, change }) => {
  const rows = [
    visit("2026-03-12", "Brackets", "Brackets", "", "Good", "All bonded, 24 brackets", {
      Photos: "9 pictures",
      Models: "Scan",
      Thumb: "At night",
      "Habit Note": "Talked with the parents about it.",
    }),
    visit("2026-04-16", "0.012", "0.012", "", "Good", ""),
    visit("2026-06-18", "0.014", "0.012", "", "Fair", "Bracket 5 new"),
    visit("2026-08-20", "0.014", "0.014", "", "Good", "", { Thumb: "Never" }),
    visit("2026-10-15", "0.016", "0.014", "", "Good", "Crowding upper front gone"),
    visit("2026-12-10", "0.016", "0.016", "Right, 6-27-28", "Good", "Elastics at night", { Photos: "3 pictures" }),
    row(912, "2026-11-05", { "Upper Wire": "0.014", Hygiene: "Good" }),
  ];
  const locks = new Map([[912, { Holder: "User", UserNum: 2 }]]);
  const lockOf = (PatNum) => ({ PatNum, ...(locks.get(PatNum) ?? { Holder: "Free", UserNum: null }) });
  const told = (Type, PatNum) => change({ Type, Resource: `/patients/${PatNum}`, Key: PatNum, PatNum });
  const window = (PatNum) => {
    const patient = patients.find((one) => one.PatNum === PatNum);
    if (!patient) throw refuse(404, "not_found", "Not found");
    const own = rows.filter((one) => one.PatNum === PatNum);
    const { LName, FName, MiddleI = "", Preferred = "", Guarantor = PatNum, PatStatus = "Patient" } = patient;
    return {
      PatNum,
      Patient: {
        PatNum,
        LName,
        FName,
        MiddleI,
        Preferred,
        Guarantor,
        PriProv: 1,
        ClinicNum: 0,
        PatStatus,
        IsInFamily: true,
        IsInSuperFamily: false,
        IsMerged: false,
      },
      Lock: lockOf(PatNum),
      Rows: own.toSorted((one, other) => one.DateTimeService.localeCompare(other.DateTimeService)),
      PatFields: [],
      Ortho: {
        DateFirstProc: PatNum === 913 ? "2026-03-12" : null,
        MonthsTotal: 24,
        MonthsInTreatment: PatNum === 913 ? 10 : null,
      },
    };
  };
  const mayOpen = (session) => needs(session, "ChartModule");
  return routes({
    "GET /patients/{}/OrthoChart": ({ nums: [PatNum], session }) => {
      mayOpen(session);
      return window(PatNum);
    },
    "GET /patientnotes/{}/OrthoLock": ({ nums: [PatNum] }) => lockOf(PatNum),
    "POST /patientnotes/{}/SetOrthoLock": ({ nums: [PatNum], given: { Holder }, session }) => {
      locks.set(PatNum, { Holder, UserNum: Holder === "User" ? session.user.UserNum : null });
      told("patientnote.updated", PatNum);
      return lockOf(PatNum);
    },
    "GET /audit/trail/Record": ({ query }) => {
      if (query.get("Kind") !== "OrthoChart") return pass;
      const PatNum = Number(query.get("PatNum"));
      const line = (SecurityLogNum, day, PermType, LogText, DateService) => ({
        SecurityLogNum,
        LogDateTime: `${day}T10:05:00-08:00`,
        PermType,
        LogText,
        UserNum: 2,
        UserName: "Dr. Example",
        PatNum,
        PatientName: "",
        CompName: "FRONT-1",
        FKey: 0,
        LogSource: "None",
        DateTPrevious: null,
        DateService,
      });
      const Items = [
        line(9903, "2026-12-10", "PatientFieldEdit", "Retainer changed from nothing to Lower", null),
        ...rows
          .filter((one) => one.PatNum === PatNum)
          .toReversed()
          .map(({ DateTimeService, OrthoChartRowNum, Cells }) =>
            line(
              OrthoChartRowNum,
              DateTimeService.slice(0, 10),
              "OrthoChartEditFull",
              Cells.map(({ FieldName, FieldValue }) => `${FieldName}: ${FieldValue}`).join(", "),
              DateTimeService,
            ),
          ),
      ];
      return { Items, Next: null, ServerDateTime: `${today}T18:00:00Z` };
    },
    "POST /orthocharts/Save": ({ given, session }) => {
      const { PatNum, Rows, DeletedRows = [], TakenOver } = given;
      const lock = lockOf(PatNum);
      if (!TakenOver && lock.UserNum !== session.user.UserNum)
        throw refuse(409, "not_locked_by_you", "Somebody else has this ortho chart.");
      for (const number of DeletedRows) {
        const at = rows.findIndex((one) => one.OrthoChartRowNum === number);
        if (at >= 0) rows.splice(at, 1);
      }
      for (const { OrthoChartRowNum, DateTimeService, ProvNum, Cells, Signature, SignerUserNum } of Rows) {
        let stored = rows.find((one) => one.OrthoChartRowNum === OrthoChartRowNum);
        if (!stored) {
          stored = row(PatNum, today, {}, { DateTimeService, ProvNum });
          rows.push(stored);
        }
        const values = Object.fromEntries(stored.Cells.map((one) => [one.FieldName, one.FieldValue]));
        for (const { FieldName, FieldValue } of Cells) values[FieldName] = FieldValue;
        const filled = Object.fromEntries(Object.entries(values).filter(([, value]) => value));
        stored.Cells = row(PatNum, today, filled).Cells;
        stored.UserNum = SignerUserNum ?? session.user.UserNum;
        if (Signature) stored.Signature = Signature.Clear ? "" : "0:made-up";
      }
      told("orthochart.updated", PatNum);
      return { PatNum, Rows: window(PatNum).Rows };
    },
  });
};
