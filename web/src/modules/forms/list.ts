// SPDX-License-Identifier: AGPL-3.0-or-later
// The rows of a patient's forms: what their status is called, which the filter shows, their order, what can be done with one, and how the
// choice is kept for a person. After PatientFormsList.cs of the Windows app.
import type { Schemas } from "../../api/types";
import type { MarkKind } from "../../ui/Mark";

export type FormRow = Schemas["PatientFormRow"] & {
  /** With the server after 1.0.0. Of an eForm: a patient is to fill it, and nobody has given it in yet. */
  IsUnfinished?: boolean;
  /** Where the server lists `ImportsByItself` on `/eforms`: some answers go into the chart by themselves, and nobody has asked for it yet. */
  IsImportDue?: boolean;
};
export type Kind = "Sheet" | "eForm" | "Document";

export const kindOf = ({ DocNum, SheetNum }: FormRow): Kind => (DocNum ? "Document" : SheetNum ? "Sheet" : "eForm");

/** The three kinds number their records independently. */
export function keyOf(row: FormRow): string {
  if (row.DocNum) return `document ${row.DocNum}`;
  return row.SheetNum ? `sheet ${row.SheetNum}` : `eform ${row.EFormNum}`;
}

/** Where a click on the row leads. */
export function addressOf(row: FormRow, PatNum: number): string {
  if (row.DocNum) return `/patients/${PatNum}/images?document=${row.DocNum}`;
  // With the patient in the address the page opens the record before it reads anything of the form.
  return row.SheetNum ? `/forms/${row.SheetNum}?PatNum=${PatNum}` : `/forms/${row.EFormNum}?Is=eForm&PatNum=${PatNum}`;
}

// ---- Status ------------------------------------------------------------------------------------------------------------------------

const importableSheets: readonly FormRow["SheetType"][] = ["PatientForm", "MedicalHistory"];

/** Whether its answers can be taken over into the chart. */
export const isImportable = (row: FormRow): boolean =>
  kindOf(row) === "eForm" || (kindOf(row) === "Sheet" && importableSheets.includes(row.SheetType));

const isInKiosk = ({ ShowInTerminal = 0 }: FormRow): boolean => ShowInTerminal > 0;

/** The patient has answered, and nobody has taken the answers over yet. */
export const awaitsImport = (row: FormRow): boolean =>
  isImportable(row) &&
  !row.IsUnfinished &&
  !row.IsImported &&
  !isInKiosk(row) &&
  (kindOf(row) === "eForm" ? row.Status === "Filled" : Boolean(row.IsWebForm || row.DateTimeSubmitted));

/** Nothing for a document, and for a sheet about which there is nothing to say. */
export function statusOf(row: FormRow): { text: string; kind: MarkKind } | null {
  const words: string[] = [];
  if (kindOf(row) === "Sheet") {
    if (isInKiosk(row)) words.push("Kiosk");
    if (row.IsWebForm) words.push("Submitted online");
  }
  if (kindOf(row) === "eForm") {
    if (row.Status === "ShowInEClipboard") words.push("Waiting for patient");
    else if (row.IsUnfinished) words.push("Being filled");
    if (!row.IsUnfinished && row.Status === "Filled") words.push("Filled");
  }
  if (row.IsImported) words.push("Imported");
  if (words.length === 0) return kindOf(row) === "eForm" ? { text: "None", kind: "plain" } : null;
  const isWaiting = isInKiosk(row) || row.IsUnfinished || row.Status === "ShowInEClipboard";
  return { text: words.join(", "), kind: isWaiting ? "accent" : awaitsImport(row) ? "attention" : "good" };
}

// ---- Filter, order, and how both are kept --------------------------------------------------------------------------------------------

/** In the order in which their numbers are kept. */
export const shows = ["Both", "Sheets", "eForms"] as const;
export const sorts = ["Date and Time", "Description, Date and Time"] as const;
export interface View {
  show: (typeof shows)[number];
  sort: (typeof sorts)[number];
}

const fits = (row: FormRow, show: View["show"]) => show === "Both" || (kindOf(row) === "eForm") === (show === "eForms");

/** The newest first. A scanned form counts as a sheet, as before there were eForms. */
export function shownOf(rows: readonly FormRow[], { show, sort }: View): readonly FormRow[] {
  const byDay = (one: FormRow, other: FormRow) => (other.DateTime ?? "").localeCompare(one.DateTime ?? "");
  const byWords = (one: FormRow, other: FormRow) =>
    one.Description.localeCompare(other.Description, "en-US", { sensitivity: "base" }) || byDay(one, other);
  return rows.filter((row) => fits(row, show)).sort(sort === "Date and Time" ? byDay : byWords);
}

export const viewText = ({ show, sort }: View): string => `Show=${shows.indexOf(show)};Sort=${sorts.indexOf(sort)}`;

/** What is missing or can't be read is as for somebody who never chose. */
export function readView(text: string | undefined): View {
  const numberOf = (name: string) => {
    const found = (text ?? "").split(";").find((part) => part.split("=")[0]?.trim().toLowerCase() === name);
    const value = found?.split("=")[1]?.trim();
    return value && /^\d+$/.test(value) ? Number(value) : 0;
  };
  return { show: shows[numberOf("show")] ?? "Both", sort: sorts[numberOf("sort")] ?? "Date and Time" };
}

// ---- What can be done with one ------------------------------------------------------------------------------------------------------

/** Why Pre-Fill and Copy can't be had for it. */
export function whyNoCopy(row: FormRow): string | undefined {
  if (kindOf(row) === "eForm") return "Works with sheets only, not eForms.";
  return kindOf(row) === "Document" ? "Works with sheets only, not scanned documents." : undefined;
}

export function whyNoImport(row: FormRow): string | undefined {
  if (kindOf(row) === "Document") return "Scanned documents (PDFs) can't be imported.";
  if (row.IsUnfinished) return "It is still being filled.";
  return isImportable(row) ? undefined : "Only patient form and medical history sheets can be imported.";
}

export const hasKioskForms = (rows: readonly FormRow[]): boolean => rows.some(isInKiosk);
