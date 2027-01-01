// SPDX-License-Identifier: AGPL-3.0-or-later
// A layout as a file, in the form in which the Windows app writes and reads it (FormSheetExport.cs, FormSheetTools.cs): so it goes from one practice to another,
// and from one of the two apps to the other.
import type { Operations, Schemas } from "../../../api/types";
import { rootOf } from "../../../app/xml";
import { mayStandOnDashboard } from "./editor/dashboard";

type Def = Schemas["SheetDef"];
type Field = Schemas["SheetFieldDef"];
type Save = Operations["saveSheetDef"]["Body"];
type Whole = Operations["getSheetDefWhole"]["Answer"];

/** What an element holds: words, a whole number, a number, yes or no, a time, or one of these names. */
type Holds = "words" | "whole" | "number" | "yes" | "time" | readonly string[];

const kinds = [
  "LabelPatient",
  "LabelCarrier",
  "LabelReferral",
  "ReferralSlip",
  "LabelAppointment",
  "Rx",
  "Consent",
  "PatientLetter",
  "ReferralLetter",
  "PatientForm",
  "RoutingSlip",
  "MedicalHistory",
  "LabSlip",
  "ExamSheet",
  "DepositSlip",
  "Statement",
  "MedLabResults",
  "TreatmentPlan",
  "Screening",
  "PaymentPlan",
  "RxMulti",
  "ERA",
  "ERAGridHeader",
  "RxInstruction",
  "PatientDashboard",
  "PatientDashboardWidget",
  "ChartModule",
  "None",
  "Check",
] as const satisfies readonly Schemas["SheetTypeEnum"][];
const fieldTypes = [
  "OutputText",
  "InputField",
  "StaticText",
  "Parameter",
  "Image",
  "Drawing",
  "Line",
  "Rectangle",
  "CheckBox",
  "SigBox",
  "PatImage",
  "Special",
  "Grid",
  "ComboBox",
  "ScreenChart",
  "MobileHeader",
  "SigBoxPractice",
  "MobileStaticText",
] as const satisfies readonly Schemas["SheetFieldType"][];
const growths = [
  "None",
  "DownLocal",
  "DownGlobal",
  "FillRightDown",
  "FillDown",
  "FillRight",
  "FillDownFitColumns",
] as const satisfies readonly Schemas["GrowthBehaviorEnum"][];
const modes = [
  "Default",
  "TreatPlan",
  "Ecw",
  "EcwTreatPlan",
  "Orion",
  "OrionTreatPlan",
  "MedicalPractice",
  "MedicalPracticeTreatPlan",
] as const satisfies readonly Schemas["SheetFieldLayoutMode"][];

/** In the order in which the Windows app writes them. */
const ofLayout = {
  SheetDefNum: "whole",
  Description: "words",
  SheetType: kinds,
  FontSize: "number",
  FontName: "words",
  Width: "whole",
  Height: "whole",
  IsLandscape: "yes",
  PageCount: "whole",
  IsMultiPage: "yes",
  BypassGlobalLock: ["NeverBypass", "BypassIfZero", "BypassAlways"],
  HasMobileLayout: "yes",
  DateTCreated: "time",
  RevID: "whole",
  AutoCheckSaveImage: "yes",
  AutoCheckSaveImageDocCategory: "whole",
} as const satisfies Record<keyof Def, Holds>;
const ofField = {
  SheetFieldDefNum: "whole",
  SheetDefNum: "whole",
  FieldType: fieldTypes,
  FieldName: "words",
  FieldValue: "words",
  FontSize: "number",
  FontName: "words",
  FontIsBold: "yes",
  XPos: "whole",
  YPos: "whole",
  Width: "whole",
  Height: "whole",
  GrowthBehavior: growths,
  RadioButtonValue: "words",
  RadioButtonGroup: "words",
  IsRequired: "yes",
  TabOrder: "whole",
  ReportableName: "words",
  TextAlign: ["Left", "Right", "Center"],
  IsPaymentOption: "yes",
  IsLocked: "yes",
  TabOrderMobile: "whole",
  UiLabelMobile: "words",
  UiLabelMobileRadioButton: "words",
  LayoutMode: modes,
  Language: "words",
  CanElectronicallySign: "yes",
  IsSigProvRestricted: "yes",
  ItemColor: "whole",
} as const satisfies Record<keyof Field, Holds>;

/** The pictures by name that a layout needs beside it. The program brings one with it. */
export const picturesOf = (fields: readonly Field[]): readonly string[] => [
  ...new Set(
    fields.flatMap(({ FieldType, FieldName }) =>
      FieldType === "Image" && FieldName && FieldName !== "Patient Info.gif" ? [FieldName] : [],
    ),
  ),
];

// ---- Written -----------------------------------------------------------------------------------------------------------------------------

/** For a layout from before the program kept the day. */
const noDay = "0001-01-01T00:00:00";
/** A line's end is written as a sign of its own: whoever reads plain ones turns them into the short form. */
const escaped = (text: string): string =>
  text
    // biome-ignore lint/suspicious/noControlCharactersInRegex: a file of this form can't have them
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/\r/g, "&#xD;");
const usualOf = (what: Holds): string | number =>
  what === "words"
    ? ""
    : what === "yes"
      ? "false"
      : what === "time"
        ? noDay
        : typeof what === "string"
          ? 0
          : (what[0] ?? "");
/** What only a newer server knows stands at the end: a reader that doesn't know it either passes it over. */
function elements(row: object, holds: Readonly<Record<string, Holds>>, before: string): string {
  const more = Object.entries(row).filter(([name, value]) => !Object.hasOwn(holds, name) && typeof value !== "object");
  return [...Object.entries(holds).map(([name, what]) => [name, { ...row }[name as never] ?? usualOf(what)]), ...more]
    .map(([name, value]) => {
      const text = escaped(String(value));
      return `${before}${text ? `<${name}>${text}</${name}>` : `<${name} />`}\r\n`;
    })
    .join("");
}

export function asFile({ SheetDef, Fields }: Whole): string {
  const fields = Fields.map(
    (one) =>
      `    <SheetFieldDef>\r\n      <IsNew>false</IsNew>\r\n${elements(one, ofField, "      ")}    </SheetFieldDef>\r\n`,
  ).join("");
  return [
    '<?xml version="1.0" encoding="utf-8"?>\r\n',
    '<SheetDef xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xmlns:xsd="http://www.w3.org/2001/XMLSchema">\r\n',
    "  <IsNew>false</IsNew>\r\n",
    elements(SheetDef, ofLayout, "  "),
    `  <SheetFieldDefs>\r\n${fields}  </SheetFieldDefs>\r\n`,
    "</SheetDef>",
  ].join("");
}

// ---- Read --------------------------------------------------------------------------------------------------------------------------------

export interface FromFile {
  body: Omit<Save, "Fields"> & { Fields: Omit<Field, "SheetFieldDefNum" | "SheetDefNum">[] };
  /** What stands in the file and can't be kept, by its names. */
  leftOut: readonly string[];
  /** Fields that no dashboard can have. */
  noPlace: readonly Omit<Field, "SheetFieldDefNum" | "SheetDefNum">[];
}
class Wrong extends Error {}

const notOurs = "It is no layout of a sheet.";
const mostFields = 5000;
/** They say something about the row in the program's memory, and nothing about the layout. */
const silent = ["IsNew", "TagODXml", "SheetFieldDefs"];
/** What was never filled in is nothing that one could miss. */
const isNothing = (text: string) => ["", "0", "false"].includes(text.trim());

function readAs(name: string, text: string, what: Holds): string | number | boolean {
  const wrong = () => new Wrong(`${name} can't be “${text.trim().slice(0, 40)}”.`);
  if (what === "words" || what === "time") return text;
  const word = text.trim();
  if (what === "yes") {
    if (!["true", "false", "1", "0"].includes(word)) throw wrong();
    return word === "true" || word === "1";
  }
  if (what === "whole" || what === "number") {
    const value = word === "" ? Number.NaN : Number(word);
    if (what === "whole" ? !Number.isSafeInteger(value) : !Number.isFinite(value)) throw wrong();
    return value;
  }
  if (!what.includes(word)) throw wrong();
  return word;
}
function rowOf(
  element: Element,
  holds: Readonly<Record<string, Holds>>,
  leftOut: Set<string>,
): Record<string, unknown> {
  const row: Record<string, unknown> = {};
  for (const child of element.children) {
    const { localName: name, textContent } = child;
    const text = textContent ?? "";
    if (silent.includes(name)) continue;
    const what = Object.hasOwn(holds, name) ? holds[name] : undefined;
    if (what) row[name] = readAs(name, text, what);
    else if (!isNothing(text)) leftOut.add(name);
  }
  return row;
}

const black = -16777216;
/**
 * `isCategory`: whether a number is an image category here. In another practice the same number is something else, or nothing. `dashboard`: it is to be one,
 * and no paper; with the category that has the practice's pictures of patients, as the picture on it is one of these.
 */
export function fromFile(
  text: string,
  isCategory: (number: number) => boolean,
  dashboard?: { pictures: number },
): FromFile | { wrong: string } {
  const root = rootOf(text);
  if (root?.localName !== "SheetDef") return { wrong: notOurs };
  const leftOut = new Set<string>();
  try {
    const row = rowOf(root, ofLayout, leftOut) as Def;
    const { SheetDefNum: _, DateTCreated, RevID, AutoCheckSaveImageDocCategory: category, ...def } = row;
    if (!def.SheetType) return { wrong: notOurs };
    const isOnScreen = def.SheetType === "PatientDashboard" || def.SheetType === "PatientDashboardWidget";
    if (isOnScreen && !dashboard)
      return { wrong: "It is a dashboard, and no layout of a sheet. Import it at Patient Dashboards." };
    if (!isOnScreen && dashboard) return { wrong: "It is a layout of a sheet, and no dashboard. Import it at Sheets." };
    const list = [...root.children].find(({ localName }) => localName === "SheetFieldDefs");
    const fields = [...(list?.children ?? [])].filter(({ localName }) => localName === "SheetFieldDef");
    if (fields.length > mostFields) return { wrong: `It has more than ${mostFields} fields.` };
    if (category && !isCategory(category)) leftOut.add("AutoCheckSaveImageDocCategory");
    const read = fields.map((one) => {
      const {
        SheetFieldDefNum: __,
        SheetDefNum: ___,
        FieldValue = "",
        ItemColor,
        ...field
      } = rowOf(one, ofField, leftOut) as Field;
      if (!field.FieldType) throw new Wrong("A field has no kind.");
      return {
        ...field,
        // Reading a file makes all line ends short ones. Those of a layout are the long ones.
        FieldValue: FieldValue.replace(/\r?\n/g, "\r\n"),
        // Files from before there was a color have none, and mean black.
        ItemColor: ItemColor || black,
        ...(dashboard && field.FieldType === "PatImage" && { FieldName: String(dashboard.pictures) }),
      };
    });
    const [Fields, noPlace] = dashboard
      ? [read.filter(mayStandOnDashboard), read.filter((one) => !mayStandOnDashboard(one))]
      : [read, []];
    return {
      body: {
        SheetDef: { ...def, ...(category && isCategory(category) && { AutoCheckSaveImageDocCategory: category }) },
        Fields,
        ...(RevID !== undefined && { RevID }),
        // One from before the program kept the day prints its words a little higher, here too.
        ...((!DateTCreated || Number(DateTCreated.slice(0, 4)) < 1880) && { IsCopyWithoutDate: true }),
      },
      leftOut: [...leftOut],
      noPlace,
    };
  } catch (error) {
    if (error instanceof Wrong) return { wrong: error.message };
    throw error;
  }
}
