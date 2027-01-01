// SPDX-License-Identifier: AGPL-3.0-or-later
// What a layout's own properties may be: after FormSheetDef, the page buttons of FormSheetDefEdit, and SheetDefs of the Windows app.

import { matches, standIns } from "../../../../app/font-measures.data";
import { isOnePageKind } from "../../../../app/sheets/drawing";
import { isKnown } from "../../../../app/sheets/letters";
import { type Kind, kindName, nameFault } from "../sheets";
import { hasRefusedWord, isDashboard } from "./dashboard";
import { changesOf, type Def, type Draft, type FieldDef, type Item, type Whole } from "./draft";
import { isMainTable, wrongForms } from "./forms";
import { lowest, pageCount, pageSize, pagesNeeded, roomOf } from "./pages";

// ---- Kinds ----------------------------------------------------------------------------------------------------------------------------

/** As the program begins a new one: labels and referral slips have a paper of their own. */
export function startOf(kind: Kind): { FontSize: number; Width: number; Height: number; IsLandscape: boolean } {
  if (kind === "LabelCarrier" || kind === "LabelPatient" || kind === "LabelReferral")
    return { FontSize: 12, Width: 108, Height: 346, IsLandscape: true };
  return kind === "ReferralSlip"
    ? { FontSize: 9, Width: 450, Height: 650, IsLandscape: false }
    : { FontSize: 9, Width: 850, Height: 1100, IsLandscape: false };
}
export const usualFont = "Microsoft Sans Serif";

/** Those that the web server can draw. */
export const fonts: readonly string[] = [
  ...matches.map(([named]) => named),
  ...standIns.map(({ named }) => named),
].sort();
export const isFontKnown = (family: string): boolean => isKnown({ family, size: 9, isBold: false });

// ---- Pages ----------------------------------------------------------------------------------------------------------------------------

export const mostPages = 10;

/** Why there can't be one page more, or less. */
export function whyNoPageMore(def: Def): string | undefined {
  if (isOnePageKind(def.SheetType)) return `${kindName(def.SheetType as Kind)}: always one page.`;
  return pageCount(def) >= mostPages ? `${mostPages} pages are the most.` : undefined;
}
export function whyNoPageLess({ def, items }: Draft): string | undefined {
  const pages = pageCount(def);
  if (pages === 1) return "It has only one page.";
  return pagesNeeded(def, lowest(items)) >= pages
    ? "Something stands on the last page, perhaps in another language."
    : undefined;
}

// ---- Faults ---------------------------------------------------------------------------------------------------------------------------

export type Faults = { readonly [Name in keyof Def]?: string };

/** No paper is smaller than a tenth of an inch, or larger than 50 inches. */
const edges = { least: 10, most: 5000 };
const smallest = 2;
const largest = 300;

const pageNames = ["Width", "Height", "IsLandscape", "PageCount"] as const;

/** The least height of a page on which all fields have room. */
function leastHeight(def: Def, end: number): number {
  const [edge, now] = def.IsLandscape ? (["Width", def.Width] as const) : (["Height", def.Height] as const);
  let height = now ?? 0;
  while (height < edges.most && roomOf({ ...def, [edge]: height }) < end) height++;
  return height;
}

/** `base`: what is stored. An old layout whose fields stand too low can still be changed in all else. */
export function faultsOf({ def, items }: Draft, base: Whole | null): Faults {
  const { Description = "", SheetType, FontSize = 0, FontName = "", Width = 0, Height = 0, IsLandscape } = def;
  const faults: { [Name in keyof Def]?: string } = {};
  const name = nameFault(Description, SheetType as Kind);
  if (name) faults.Description = name;
  if (!FontName.trim()) faults.FontName = "A font is needed.";
  if (!(FontSize >= smallest && FontSize <= largest)) faults.FontSize = `From ${smallest} to ${largest} points.`;
  const isEdge = (value: number) => Number.isInteger(value) && value >= edges.least && value <= edges.most;
  if (!isEdge(Width)) faults.Width = `From ${edges.least} to ${edges.most}.`;
  if (!isEdge(Height)) faults.Height = `From ${edges.least} to ${edges.most}.`;
  const isOther = !base || pageNames.some((one) => (base.SheetDef[one] ?? null) !== (def[one] ?? null));
  // Across, a page is as high as the layout is wide.
  const edge = IsLandscape ? "Width" : "Height";
  const end = lowest(items);
  if (isOther && !faults.Width && !faults.Height && end > roomOf(def))
    faults[edge] = `At least ${leastHeight(def, end)}, as the lowest field ends there.`;
  const lacking = def.HasMobileLayout && !base?.SheetDef.HasMobileLayout ? withoutCaption(items) : [];
  if (lacking.length > 0)
    faults.HasMobileLayout = `${lacking.length === 1 ? "1 field has" : `${lacking.length} fields have`} no caption for phones yet: ${named(lacking)}.`;
  return faults;
}

export interface FieldFault {
  /** Empty for what stands at no field. */
  key: string;
  /** "“Welcome”: it stands outside the paper." */
  text: string;
}
function faultOfField(field: FieldDef, width: number, height: number, isOnScreen: boolean): string | null {
  if (isOnScreen && field.FieldType === "StaticText" && hasRefusedWord(field))
    return "[patientPortalCredentials] can't stand on a dashboard: looking at it would make a password for the patient.";
  const { FieldType, XPos = 0, YPos = 0, Width = 0, Height = 0, FontSize } = field;
  if (FieldType === "MobileHeader") return field.UiLabelMobile?.trim() ? null : "It has no words.";
  const isLine = FieldType === "Line";
  if (isLine ? Width === 0 && Height === 0 : Width < 1 || Height < 1)
    return isLine ? "It has no length." : "It has no width or no height.";
  const [right, foot] = [Math.max(XPos, XPos + Width), Math.max(YPos, YPos + Height)];
  if (Math.min(XPos, XPos + Width) < 0 || Math.min(YPos, YPos + Height) < 0 || right > width || foot > height)
    return "It stands outside the paper.";
  if (FieldType === "Image" && !field.FieldName) return "No picture is chosen.";
  if (FieldType === "PatImage" && !Number(field.FieldName)) return "No image category is chosen.";
  if (FieldType === "StaticText" && !field.FieldValue) return "It has no words.";
  const isOdd = isText(field) && FontSize !== undefined && !(FontSize >= smallest && FontSize <= largest);
  return isOdd ? `Its letters are from ${smallest} to ${largest} points.` : null;
}
/** The same kind and name in the same language. */
const isLike = (one: FieldDef, other: FieldDef): boolean =>
  one.FieldType === other.FieldType &&
  one.FieldName === other.FieldName &&
  (one.Language ?? "") === (other.Language ?? "");
/** Only of what is new or has changed: what has stood there for years holds nothing up. */
export function fieldFaults({ def, items }: Draft, base: Whole | null): readonly FieldFault[] {
  const { width } = pageSize(def);
  const height = roomOf(def);
  const before = new Map((base?.Fields ?? []).map((field) => [field.SheetFieldDefNum, field]));
  const isNew = ({ field }: Item) => {
    const was = before.get(field.SheetFieldDefNum);
    return !was || Object.keys(changesOf(was, field)).length > 0;
  };
  const left = new Set(items.map(({ field }) => field.SheetFieldDefNum));
  const gone = (base?.Fields ?? []).filter(({ SheetFieldDefNum }) => !left.has(SheetFieldDefNum));
  const named = new Map(items.map(({ key, field }) => [key, fieldName(field)]));
  const wrong = [
    ...items.filter(isNew).flatMap(({ key, field }) => {
      const text = faultOfField(field, width, height, isDashboard(def));
      return text ? [{ key, text }] : [];
    }),
    ...wrongForms({ def, items }, isNew, gone),
  ];
  const tables = gone.filter(isMainTable).filter((one) => !items.some(({ field }) => isLike(field, one)));
  return [
    ...wrong.map(({ key, text }) => ({ key, text: `${named.get(key)}: ${text}` })),
    ...tables.map(() => ({ key: "", text: "A treatment plan needs its main table. Undo brings it back, or Add." })),
  ];
}
/** The server raises the revision then: a field came or went, or fixed words have changed. */
export function isNewRevision({ items }: Draft, base: Whole): boolean {
  const before = new Map(base.Fields.map((field) => [field.SheetFieldDefNum, field]));
  return (
    items.length !== base.Fields.length ||
    items.some(({ field }) => {
      const was = before.get(field.SheetFieldDefNum);
      return !was || (field.FieldType === "StaticText" && (was.FieldValue ?? "") !== (field.FieldValue ?? ""));
    })
  );
}

/** Whether anything at all of its fields is another than it is stored. */
export const hasOtherFields = ({ items }: Draft, { Fields }: Whole): boolean => {
  const before = new Map(Fields.map((field) => [field.SheetFieldDefNum, field]));
  return (
    items.length !== Fields.length ||
    items.some(({ field }) => {
      const was = before.get(field.SheetFieldDefNum);
      return !was || Object.keys(changesOf(was, field)).length > 0;
    })
  );
};

const few = 5;
const named = (fields: readonly FieldDef[]): string => {
  const names = fields.slice(0, few).map(({ FieldName, FieldType }) => FieldName || FieldType || "a field");
  return fields.length > few ? `${names.join(", ")} and ${fields.length - few} more` : names.join(", ");
};

const captioned: readonly FieldDef["FieldType"][] = ["ComboBox", "InputField", "MobileHeader", "SigBox", "OutputText"];
/** What stands in the list for phones and would have no words there (`MergeMobileSheetFieldDefs`). */
export const withoutCaption = (items: readonly Item[]): readonly FieldDef[] =>
  items
    .map(({ field }) => field)
    .filter((field) => {
      const { FieldType, FieldName = "", TabOrderMobile = 0 } = field;
      if (FieldType === "StaticText") return TabOrderMobile >= 1 && !field.FieldValue;
      if (FieldType === "CheckBox")
        // A medication's box has the caption of the field beside it.
        return !FieldName.includes("checkMed") && !field.UiLabelMobileRadioButton && !field.RadioButtonValue;
      return captioned.includes(FieldType) && !field.UiLabelMobile;
    });

// ---- All letters smaller ----------------------------------------------------------------------------------------------------------------

const smaller = (size: number): number => (size < 2.5 ? smallest : size - 0.5);
const isText = ({ FieldType }: FieldDef) =>
  FieldType === "InputField" || FieldType === "OutputText" || FieldType === "StaticText";
/** Half a point less for the layout and for each text in every language. What has no size of its own gets none. */
export const lettersSmaller = ({ def, items }: Draft): Draft => ({
  def: def.FontSize ? { ...def, FontSize: smaller(def.FontSize) } : def,
  items: items.map((item) => {
    const { key, field } = item;
    return isText(field) && field.FontSize ? { key, field: { ...field, FontSize: smaller(field.FontSize) } } : item;
  }),
});
export const areSmallest = ({ def, items }: Draft): boolean =>
  (def.FontSize ?? 0) <= smallest && items.every(({ field }) => !isText(field) || (field.FontSize ?? 0) <= smallest);

// ---- Words ------------------------------------------------------------------------------------------------------------------------------

/** As a person calls them: in what both have changed, and beside the fields. */
export const propertyNames: Readonly<Partial<Record<keyof Def, string>>> = {
  Description: "Description",
  FontName: "Font",
  FontSize: "Font size",
  Width: "Width",
  Height: "Height",
  IsLandscape: "Landscape",
  PageCount: "Pages",
  BypassGlobalLock: "Bypass lock date",
  HasMobileLayout: "Use Mobile Layout",
  AutoCheckSaveImage: "Save to Images",
  AutoCheckSaveImageDocCategory: "Image category",
};

/** "FName", "Welcome to…", "a line": enough to know which one it is. */
export function fieldName({ FieldType, FieldName, FieldValue, UiLabelMobile }: FieldDef): string {
  const own = FieldType === "StaticText" ? FieldValue : FieldType === "MobileHeader" ? UiLabelMobile : "";
  const words = (own ?? "").trim().replace(/\s+/g, " ");
  if (words) return `“${words.length > 40 ? `${words.slice(0, 40)}…` : words}”`;
  return FieldName || kindOfField(FieldType);
}
const kindsOfFields: Readonly<Record<string, string>> = {
  OutputText: "Printed field",
  InputField: "Field to fill",
  StaticText: "Fixed text",
  Image: "Picture",
  PatImage: "Patient's picture",
  Line: "Line",
  Rectangle: "Frame",
  CheckBox: "Check box",
  ComboBox: "List",
  SigBox: "Signature",
  SigBoxPractice: "Practice's signature",
  Special: "Special field",
  Grid: "Table",
  ScreenChart: "Screening chart",
  MobileHeader: "Header on phones",
};
/** One that nobody knows here goes by its own word. */
export const isFieldKnown = (type: string | undefined): boolean => type !== undefined && type in kindsOfFields;
export const kindOfField = (type: string | undefined): string => kindsOfFields[type ?? ""] ?? type ?? "Field";
/** "Fixed text “Welcome”", and "Line" for one that has no name of its own. */
export const calledOf = (field: FieldDef): string =>
  [...new Set([kindOfField(field.FieldType), fieldName(field)])].join(" ");
/** What one sets of a field, in the words of its card. */
export const memberNames: Readonly<Partial<Record<keyof FieldDef, string>>> = {
  FieldName: "Name",
  FieldValue: "Words",
  XPos: "Across",
  YPos: "Down",
  FontName: "Font",
  FontSize: "Size",
  FontIsBold: "Bold",
  TextAlign: "Alignment",
  GrowthBehavior: "Growth",
  ItemColor: "Color",
  IsLocked: "Locked",
  IsRequired: "Required",
  IsPaymentOption: "Payment option",
  TabOrder: "Order of the Tab key",
  ReportableName: "Reportable name",
  RadioButtonGroup: "Group",
  RadioButtonValue: "Value",
  UiLabelMobile: "Caption on phones",
  UiLabelMobileRadioButton: "Caption of the box",
};
/** "8.5 × 11 in" */
export const inchesOf = (def: Def): string => {
  const { width, height } = pageSize(def);
  return `${width / 100} × ${height / 100} in`;
};

// ---- Public health ----------------------------------------------------------------------------------------------------------------------

/**
 * Fields of a feature that the practice has hidden: the program's designer takes them out of a patient form when it is saved, in every language, and so does
 * the page, as `saveSheetDef` doesn't. `names`: those that the server names.
 */
export const hiddenByPractice = (
  { def, items }: Draft,
  names: readonly string[],
  isHidden: boolean,
): readonly Item[] =>
  isHidden && def.SheetType === "PatientForm" ? items.filter(({ field }) => names.includes(field.FieldName ?? "")) : [];

/** "3 fields of public health are taken out, as that feature is hidden here: …" */
export function takenOutText(items: readonly Item[]): string {
  const names = [...new Set(items.map(({ field }) => field.FieldName))].join(", ");
  const what = items.length === 1 ? "1 field of public health is" : `${items.length} fields of public health are`;
  return `${what} taken out, as that feature is hidden here: ${names}.`;
}
