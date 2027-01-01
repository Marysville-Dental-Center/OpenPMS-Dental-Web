// SPDX-License-Identifier: AGPL-3.0-or-later
// Exam sheets for the made-up web server (dev/world.mjs): three of Ines Demo, 912, one of them signed and one whose layout is gone. What
// somebody adds is filled and kept by the made-up forms beside this, and doesn't come into this list.
import { pass, routes } from "../../../../../dev/world.mjs";

const SheetDefNum = 721;
const look = { FontSize: 10, FontName: "Arial", FontIsBold: false, ItemColor: -16777216, TextAlign: "Left" };
let last = 772_000;
const field = (FieldType, XPos, YPos, Width, Height, more) => ({
  SheetFieldNum: ++last,
  FieldType,
  FieldName: "",
  FieldValue: "",
  ...look,
  XPos,
  YPos,
  Width,
  Height,
  GrowthBehavior: "None",
  RadioButtonValue: "",
  RadioButtonGroup: "",
  IsRequired: false,
  TabOrder: 0,
  ReportableName: "",
  IsLocked: false,
  DateTimeSig: null,
  CanElectronicallySign: false,
  IsSigProvRestricted: false,
  ...more,
});
const words = (y, FieldValue, more) => field("StaticText", 60, y, 300, 18, { FieldValue, ...more });

/** What was found, each in its line. */
const fieldsOf = (SheetNum, found, DateTimeSig) =>
  [
    words(50, "Sample exam", { FontSize: 18, FontIsBold: true, Height: 30 }),
    ...Object.entries(found).flatMap(([name, FieldValue], at) => [
      words(120 + at * 40, name),
      field("InputField", 380, 120 + at * 40, 400, 18, { FieldName: "misc", ReportableName: name, FieldValue }),
      field("Line", 380, 139 + at * 40, 400, 0),
    ]),
    field("SigBox", 60, 420, 364, 81, { DateTimeSig }),
  ].map((one) => ({ ...one, SheetNum }));

const sheet = (SheetNum, DateTimeSheet, Description, more) => ({
  SheetNum,
  SheetType: "ExamSheet",
  PatNum: 912,
  DateTimeSheet,
  FontSize: 10,
  FontName: "Arial",
  Width: 850,
  Height: 1100,
  IsLandscape: false,
  InternalNote: "",
  Description,
  ShowInTerminal: 0,
  IsWebForm: false,
  IsMultiPage: false,
  IsDeleted: false,
  SheetDefNum,
  DocNum: null,
  ClinicNum: null,
  DateTSheetEdited: DateTimeSheet,
  HasMobileLayout: false,
  RevID: 1,
  WebFormSheetID: null,
  DateTimeSubmitted: null,
  ...more,
});
const found = { Jaw: "opens straight, 42 mm", Muscles: "left side tender", Bite: "even", Tongue: "nothing found" };
const exams = [
  [
    sheet(77_201, "2024-06-03T10:20:00-07:00", "Older sample exam", { SheetDefNum: 9999 }),
    { Jaw: "opens straight" },
    null,
  ],
  [sheet(77_202, "2025-11-18T09:30:00-08:00", "Sample exam"), found, "2025-11-18T09:45:00-08:00"],
  [sheet(77_203, "2026-12-31T09:15:00-08:00", "Sample exam"), { ...found, Muscles: "nothing found" }, null],
].map(([Sheet, all, signed]) => ({ Sheet, Fields: fieldsOf(Sheet.SheetNum, all, signed), signed }));

export const lists = {
  SheetDefs: [{ SheetDefNum, SheetType: "ExamSheet", Description: "Sample exam", BypassGlobalLock: "NeverBypass" }],
};
export const looks = [912, 1204].map((number) => `/patients/${number}/exam-sheets`);

export const begin = () =>
  routes({
    "GET /sheets": ({ query }) => {
      if (query.get("SheetType") !== "ExamSheet") return pass;
      const Items = exams.map(({ Sheet }) => Sheet).filter(({ PatNum }) => PatNum === Number(query.get("PatNum")));
      return { Items, Next: null, ServerDateTime: new Date().toISOString() };
    },
    "GET /sheets/{}/Whole": ({ nums: [SheetNum] }) => {
      const one = exams.find(({ Sheet }) => Sheet.SheetNum === SheetNum);
      if (!one) return pass;
      const box = one.Fields.find(({ FieldType }) => FieldType === "SigBox");
      const IsSigned = one.signed !== null;
      return {
        Sheet: one.Sheet,
        Fields: one.Fields,
        Signatures: [{ SheetFieldNum: box.SheetFieldNum, IsSigned, Valid: IsSigned ? true : null }],
        Grids: [],
      };
    },
  });
