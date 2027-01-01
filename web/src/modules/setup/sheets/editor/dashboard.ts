// SPDX-License-Identifier: AGPL-3.0-or-later
// A dashboard: what stands beside the pages of a patient (UserControlDashboardWidget.cs). It is a layout like the others, for the screen and no paper: it has no
// pages, no languages and no order of the Tab key, and nothing on it is filled in or grows. The server's word for this kind (`getSheetKind`) says nothing
// of its fields, so what can stand on one is here.
import type { Def, FieldDef } from "./draft";
import type { Offered, SheetKind } from "./offered";

export const isDashboard = ({ SheetType }: Def): boolean => SheetType === "PatientDashboardWidget";

const special = (FieldName: string, Width: number, Height: number) => ({
  FieldName,
  Width,
  Height,
  IsSizeFixed: false,
  KeepsShape: FieldName === "toothChart",
});
const own: Omit<SheetKind, "BuiltIn" | "Words"> = {
  SheetType: "PatientDashboardWidget",
  IsSinglePage: true,
  HasMobileLayout: false,
  CanSaveToImages: false,
  FieldTypes: ["StaticText", "PatImage", "Grid", "Special", "Line", "Rectangle"],
  OutputTexts: [],
  InputFields: [],
  CheckBoxes: [],
  ComboBoxLists: [],
  HiddenWithPublicHealth: [],
  Grids: [{ FieldName: "ApptsGrid", Width: 250, Height: 150, Columns: [], CanChangeGrowth: false }],
  Specials: [
    special("familyInsurance", 193, 80),
    special("individualInsurance", 193, 160),
    special("toothChart", 500, 370),
    special("toothChartLegend", 640, 14),
  ],
  ScreenCharts: [],
  HasExamWords: false,
};
/** Looking at a dashboard would make a user name and a password for the patient. */
const refused = "patientPortalCredentials";
export const hasRefusedWord = ({ FieldValue = "" }: FieldDef): boolean =>
  FieldValue.toLowerCase().includes(`[${refused.toLowerCase()}]`);

/** Whether it can stand there. Another one in a file stays out, as in the Windows app. */
export const mayStandOnDashboard = ({ FieldType, FieldName }: FieldDef): boolean =>
  FieldType === "Special"
    ? own.Specials.some((one) => one.FieldName === FieldName)
    : FieldType !== undefined && own.FieldTypes.includes(FieldType);

/** `given`: what the server says of this kind, for the words in brackets. */
export const offeredOnDashboard = ({ kind: given }: Offered): Offered => ({
  kind: {
    ...own,
    BuiltIn: given?.BuiltIn ?? [],
    Words: (given?.Words ?? []).filter((word) => word !== refused),
  },
  why: undefined,
});
/** Names as people say them, where a paper has none of these. */
export const namesOnDashboard: Readonly<Record<string, string>> = {
  ApptsGrid: "Appointments",
  familyInsurance: "Insurance of the family",
  individualInsurance: "Insurance of the patient",
};
