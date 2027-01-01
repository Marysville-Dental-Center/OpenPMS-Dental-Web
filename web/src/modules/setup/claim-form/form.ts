// SPDX-License-Identifier: AGPL-3.0-or-later
// A claim form while its fields are moved (FormClaimFormEdit.cs, FormClaimFormItemEdit.cs). Lengths are in hundredths of an inch.
import type { Schemas } from "../../../api/types";
import { amounts, dates, marks } from "./fields.data";

export type Whole = Schemas["ClaimFormWhole"];
type Saving = Schemas["ClaimFormSave"];

/** A field, or a picture. `key` is its number; below zero while it isn't saved. */
export interface Item {
  key: number;
  picture: string;
  field: string;
  format: string;
  x: number;
  y: number;
  width: number;
  height: number;
}
export interface Form {
  Description: string;
  IsHidden: boolean;
  PrintImages: boolean;
  FontName: string;
  FontSize: number;
  OffsetX: number;
  OffsetY: number;
  Width: number;
  Height: number;
  items: readonly Item[];
}

export function formOf(whole: Whole): Form {
  const hasFont = Boolean(whole.FontName) && Boolean(whole.FontSize);
  return {
    Description: whole.Description ?? "",
    IsHidden: whole.IsHidden ?? false,
    PrintImages: whole.PrintImages ?? false,
    FontName: hasFont ? (whole.FontName ?? "") : "Arial",
    FontSize: hasFont ? (whole.FontSize ?? 0) : 8,
    OffsetX: whole.OffsetX ?? 0,
    OffsetY: whole.OffsetY ?? 0,
    Width: whole.Width ?? 850,
    Height: whole.Height ?? 1100,
    items: (whole.Items ?? []).map((one) => ({
      key: one.ClaimFormItemNum ?? 0,
      picture: one.ImageFileName ?? "",
      field: one.FieldName ?? "",
      format: one.FormatString ?? "",
      x: one.XPos ?? 0,
      y: one.YPos ?? 0,
      width: one.Width ?? 0,
      height: one.Height ?? 0,
    })),
  };
}
export const bodyOf = ({ items, ...form }: Form, ClaimFormNum: number): Saving => ({
  ...(ClaimFormNum > 0 && { ClaimFormNum }),
  ...form,
  Description: form.Description.trim(),
  Items: items.map(({ key, ...one }) => ({
    ...(key > 0 && { ClaimFormItemNum: key }),
    ImageFileName: one.picture,
    FieldName: one.picture ? "" : one.field,
    FormatString: one.format,
    XPos: one.x,
    YPos: one.y,
    Width: one.width,
    Height: one.height,
  })),
});
export const withNew = (form: Form): { form: Form; key: number } => {
  const key = Math.min(0, ...form.items.map((one) => one.key)) - 1;
  const item: Item = { key, picture: "", field: "FixedText", format: "", x: 10, y: 540, width: 0, height: 0 };
  return { form: { ...form, items: [...form.items, item] }, key };
};

const between = (value: number, from: number, to: number) => Math.min(Math.max(value, from), to);
/** All that are marked, as far as the form goes. */
export const movedBy = (form: Form, keys: readonly number[], x: number, y: number): Form => ({
  ...form,
  items: form.items.map((one) =>
    keys.includes(one.key)
      ? { ...one, x: between(one.x + x, 0, form.Width), y: between(one.y + y, 0, form.Height) }
      : one,
  ),
});
/** What all of them have alike; nothing where they differ. */
export function common<Name extends keyof Item>(items: readonly Item[], name: Name): Item[Name] | null {
  const [first] = items;
  return first && items.every((one) => one[name] === first[name]) ? first[name] : null;
}

export function formFault(form: Form): string | null {
  if (!form.Description.trim()) return "You must enter a description first.";
  const isWhole = (value: number, from: number) => Number.isInteger(value) && value >= from && value <= 9999;
  if (!isWhole(form.OffsetX, -9999) || !isWhole(form.OffsetY, -9999)) return "The offsets are whole numbers.";
  if (!isWhole(form.Width, 1) || !isWhole(form.Height, 1)) return "The form needs a width and a height.";
  if (!form.FontName.trim() || !(form.FontSize > 0)) return "The form needs a font with its size.";
  const empty = form.items.find((one) => !one.picture && !one.field);
  return empty ? "Choose a field for each item, or the name of a picture." : null;
}

// ---- What stands there -----------------------------------------------------------------------------------------------------------------

const months = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];
/** As .NET writes a day: "MM/dd/yyyy", "M d yy". */
export function dayAs(format: string, year: number, month: number, day: number): string {
  const two = (value: number) => String(value).padStart(2, "0");
  return format.replace(/d{1,2}|M{1,4}|y{1,4}/g, (part) => {
    const name = months[month - 1] ?? "";
    if (part.startsWith("d")) return part.length === 2 ? two(day) : String(day);
    if (part.startsWith("M")) return [String(month), two(month), name.slice(0, 3), name][part.length - 1] ?? "";
    return part.length > 2 ? String(year).padStart(4, "0") : part.length === 2 ? two(year % 100) : String(year % 100);
  });
}

type Kind = "mark" | "date" | "amount" | "text";
const ofLine = /^P(\d{1,2})(Date|Fee|Lab|FeeMinusLab)$/;
export function kindOf(field: string): Kind {
  const [, line, own] = ofLine.exec(field) ?? [];
  if (marks.includes(field) || /^Miss\d/.test(field)) return "mark";
  if (dates.includes(field) || own === "Date") return "date";
  // The program knows the lab's amounts of ten lines only.
  if (own) return own === "Fee" || Number(line) <= 10 ? "amount" : "text";
  return amounts.includes(field) || field.startsWith("MedValAmount") ? "amount" : "text";
}
/** Amounts, and the letters of the diagnosis codes, end at the field's place. */
export const isRight = (field: string): boolean => kindOf(field) === "amount" || field === "ICDindicatorAB";

const shortOnes: Readonly<Record<string, string>> = {
  PriInsST: "ST",
  OtherInsST: "ST",
  MedUniformBillType: "831",
  MedAdmissionTypeCode: "1",
  MedAdmissionSourceCode: "1",
  MedPatientStatusCode: "01",
  ICDindicatorAB: "AB",
  Remarks: "This is a test of the remarks section of the claim form.",
  DateIllnessInjuryPregQualifier: "000",
  DateOtherQualifier: "000",
  CorrectionType: "0",
};
/** While one moves them: the kind of thing, or the name of the field. */
export function shownAs({ field, format }: Item, today: readonly [number, number, number]): string {
  const kind = kindOf(field);
  if (field === "FixedText") return format;
  if (kind === "mark") return "X";
  if (kind === "amount") return "1234.00";
  if (kind === "date") return format && dayAs(format, ...today);
  if (/^P\d{1,2}IsEmergency$/.test(field)) return "Y";
  return field.startsWith("MedConditionCode") ? "01" : (shortOnes[field] ?? field);
}

/** An invented claim with two procedures, so that one sees whether everything sits right. */
const invented: Readonly<Record<string, string>> = {
  IsStandardClaim: "X",
  PriInsCarrierName: "Sample Insurance",
  PriInsAddress: "PO Box 000",
  PriInsAddressComplete: "PO Box 000, Sampletown, CA 90000",
  PriInsCity: "Sampletown",
  PriInsST: "CA",
  PriInsZip: "90000",
  OtherInsNotExists: "X",
  SubscrLastFirst: "Demo, Ines",
  SubscrLastName: "Demo",
  SubscrFirstName: "Ines",
  SubscrAddress: "12 Invented Road",
  SubscrAddressComplete: "12 Invented Road, Sampletown, CA 90000",
  SubscrCity: "Sampletown",
  SubscrST: "CA",
  SubscrZip: "90000",
  SubscrPhone: "(555) 010-0100",
  SubscrIsFemale: "X",
  SubscrGender: "Female",
  SubscrID: "S-000912",
  SubscrIDStrict: "S-000912",
  GroupNum: "G-1001",
  GroupName: "Example Works",
  EmployerName: "Example Works",
  RelatIsSelf: "X",
  Relationship: "Self",
  PatientLastFirst: "Demo, Ines",
  PatientFirstMiddleLast: "Ines Demo",
  PatientFirstName: "Ines",
  PatientLastName: "Demo",
  PatientAddress: "12 Invented Road",
  PatientAddressComplete: "12 Invented Road, Sampletown, CA 90000",
  PatientCity: "Sampletown",
  PatientST: "CA",
  PatientZip: "90000",
  PatientPhone: "(555) 010-0100",
  PatientIsFemale: "X",
  PatientGender: "Female",
  PatientPatNum: "912",
  TotalFee: "277.00",
  PatientRelease: "Signature on File",
  PatientAssignment: "Signature on File",
  PlaceIsOffice: "X",
  PlaceNumericCode: "11",
  RadiographsNumAttached: "0",
  RadiographsNotAttached: "X",
  IsNotOrtho: "X",
  IsNotProsth: "X",
  IsNotReplacementProsth: "X",
  IsNotAccident: "X",
  BillingDentist: "Example Dental Practice",
  BillingDentistNPI: "0000000000",
  PayToDentistAddress: "1 Example Street",
  PayToDentistCity: "Sampletown",
  PayToDentistST: "CA",
  PayToDentistZip: "90000",
  TreatingDentist: "Ada Example",
  TreatingDentistSignature: "Signature on File",
  TreatingDentistNPI: "0000000000",
  TreatingDentistAddress: "1 Example Street",
  TreatingDentistCity: "Sampletown",
  TreatingDentistST: "CA",
  TreatingDentistZip: "90000",
  Miss1: "X",
  Miss16: "X",
  P1Code: "EX001",
  P1CodeAndMods: "EX001",
  P1Description: "Filling",
  P1Fee: "182.00",
  P1Surface: "MO",
  P1ToothNumber: "14",
  P1ToothNumOrArea: "14",
  P1UnitQty: "1",
  P2Code: "EX006",
  P2CodeAndMods: "EX006",
  P2Description: "Exam",
  P2Fee: "95.00",
  P2UnitQty: "1",
};
const inventedDays: Readonly<Record<string, readonly [number, number, number]>> = {
  PatientDOB: [1979, 3, 14],
  SubscrDOB: [1979, 3, 14],
  PatientReleaseDate: [2026, 12, 10],
  PatientAssignmentDate: [2026, 12, 10],
  TreatingDentistSigDate: [2026, 12, 10],
  P1Date: [2026, 12, 10],
  P2Date: [2026, 12, 10],
};
export function inventedAt({ field, format }: Item): string {
  if (field === "FixedText") return format;
  const day = inventedDays[field];
  return day ? dayAs(format || "MM/dd/yyyy", ...day) : (invented[field] ?? "");
}

/** Forms that are bought with their lines printed: nobody may hand out the picture, so none is drawn. */
const printed = [
  "ADA2006.gif",
  "ADA2012.gif",
  "ADA2012_J430D.gif",
  "ADA2018_J432.gif",
  "ADA2019_J430.gif",
  "ADA2024_J430.gif",
  "DC-217.gif",
];
export const isPrinted = (picture: string): boolean => printed.includes(picture);
