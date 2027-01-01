// SPDX-License-Identifier: AGPL-3.0-or-later
// For tests only: a made-up practice's ortho chart.
import type { Schemas } from "../../api/types";
import { type Given, readLists } from "./lists";

export const PatNum = 914;
export const today = "2026-12-31";
/** Who is signed in. */
export const UserNum = 1;

const field = (DisplayFieldNum: number, Description: string, more: object = {}) => ({
  DisplayFieldNum,
  InternalName: "",
  ItemOrder: DisplayFieldNum,
  Description,
  ColumnWidth: 100,
  Category: "OrthoChart",
  ChartViewNum: 0,
  PickList: "",
  DescriptionOverride: "",
  ...more,
});
const link = (OrthoChartTabNum: number, DisplayFieldNum: number, ItemOrder: number, ColumnWidthOverride = 0) => ({
  OrthoChartTabLinkNum: OrthoChartTabNum * 100 + DisplayFieldNum,
  ItemOrder,
  OrthoChartTabNum,
  DisplayFieldNum,
  ColumnWidthOverride,
});

export const prefs: Record<string, string> = { OrthoCaseInfoInOrthoChart: "1", UseInternationalToothNumbers: "0" };

/** As `getReferenceData` has them. */
export const rows = {
  Defs: [],
  DisplayFields: [
    field(1, "Provider", { InternalName: "Provider" }),
    field(2, "Upper Wire", { ColumnWidth: 110 }),
    field(3, "Hygiene", { PickList: "Good\r\nFair\r\nPoor" }),
    field(4, "Note"),
    field(5, "Signature", { InternalName: "Signature" }),
    field(6, "Record Note", { DescriptionOverride: "Note" }),
    field(7, "Not of this chart", { Category: "ProgressNotes" }),
  ],
  FieldDefLinks: [{ FieldDefLinkNum: 1, FieldDefNum: 2, FieldDefType: "Patient", FieldLocation: "OrthoChart" }],
  OrthoChartTabLinks: [
    link(10, 2, 1, 130),
    link(10, 1, 0),
    link(10, 3, 2),
    link(10, 4, 3),
    link(10, 5, 4),
    link(11, 6, 0),
    link(11, 99, 1),
  ],
  OrthoChartTabs: [
    { OrthoChartTabNum: 11, TabName: "Records", ItemOrder: 1, IsHidden: false },
    { OrthoChartTabNum: 10, TabName: "Visits", ItemOrder: 0, IsHidden: false },
    { OrthoChartTabNum: 12, TabName: "Put away", ItemOrder: 2, IsHidden: true },
  ],
  OrthoHardwareSpecs: [
    {
      OrthoHardwareSpecNum: 21,
      OrthoHardwareType: "Bracket",
      Description: "Sample bracket",
      ItemColor: -9868951,
      IsHidden: false,
      ItemOrder: 0,
    },
    {
      OrthoHardwareSpecNum: 22,
      OrthoHardwareType: "Wire",
      Description: "0.016",
      ItemColor: -14853157,
      IsHidden: false,
      ItemOrder: 1,
    },
    {
      OrthoHardwareSpecNum: 23,
      OrthoHardwareType: "Elastic",
      Description: "Sample elastic",
      ItemColor: -15041979,
      IsHidden: false,
      ItemOrder: 2,
    },
  ],
  OrthoRxs: [
    { OrthoRxNum: 31, OrthoHardwareSpecNum: 21, Description: "Upper brackets", ToothRange: "4,5,6", ItemOrder: 0 },
  ],
  PatFieldDefs: [
    { PatFieldDefNum: 1, FieldName: "Retainer", FieldType: "Text", ItemOrder: 0, IsHidden: false },
    { PatFieldDefNum: 2, FieldName: "Not here", FieldType: "Text", ItemOrder: 1, IsHidden: false },
  ],
  PatFieldPickItems: [],
  Providers: [{ ProvNum: 7, Abbr: "SAMP", ItemOrder: 0, IsHidden: false }],
  Userods: [
    { UserNum: 1, UserName: "fdummy", ProvNum: 0 },
    { UserNum: 2, UserName: "sample", ProvNum: 7 },
  ],
};

export const makeLists = (more: Record<string, string> = {}) =>
  readLists({
    ...rows,
    Prefs: Object.entries({ ...prefs, ...more }).map(([PrefName, ValueString]) => ({ PrefName, ValueString })),
  } as unknown as Given);

export const stored = (
  OrthoChartRowNum: number,
  day: string,
  values: Record<string, string>,
  more: Partial<Schemas["OrthoChartRow"]> = {},
): Schemas["OrthoChartRowWhole"] => ({
  OrthoChartRowNum,
  PatNum,
  DateTimeService: `${day}T00:00:00-08:00`,
  UserNum: 2,
  ProvNum: 7,
  Signature: "",
  ...more,
  Cells: Object.entries(values).map(([FieldName, FieldValue], at) => ({
    OrthoChartNum: OrthoChartRowNum * 10 + at,
    FieldName,
    FieldValue,
    OrthoChartRowNum,
  })),
});
