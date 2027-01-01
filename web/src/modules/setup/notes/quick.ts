// SPDX-License-Identifier: AGPL-3.0-or-later
// Quick paste notes as the whole list that is saved (FrmQuickPaste.xaml.cs, FrmQuickPasteCat.xaml.cs, FrmQuickPasteNoteEdit.xaml.cs).
import type { Schemas } from "../../../api/types";

export interface Note {
  /** 0 for a new one. */
  key: number;
  abbreviation: string;
  text: string;
}
export interface Category {
  key: number;
  name: string;
  /** The numbers of the kinds of text for which this category opens first. */
  types: readonly number[];
  notes: readonly Note[];
}

const names = [
  "None Procedure Appointment CommLog Adjustment Claim Email InsPlan Letter MedicalSummary ServiceNotes MedicalHistory",
  "MedicationEdit MedicationPat PatAddressNote Payment PayPlan Query Referral Rx FinancialNotes ChartTreatment",
  "MedicalUrgent Statement Recall Popup TxtMsg Task Schedule TreatPlan ClaimCustomTrack AutoNotePrompt JobManager ReadOnly",
  "Lab Equipment Etrans834Import InCaseOfEmergency ProviderSearchFilter ProgramLink PhoneEmpDefaultStatus WebChat FAQ Sheets",
]
  .join(" ")
  .split(" ");
/** Nobody but the makers of Open Dental had a use for these. */
const unused = new Set(["JobManager", "ProviderSearchFilter", "PhoneEmpDefaultStatus", "WebChat", "FAQ"]);
/** In the order of their numbers, which are what is stored. */
export const types: readonly { value: number; text: string }[] = names
  .map((name, value) => ({ value, text: name }))
  .filter(({ text }) => !unused.has(text));

export const categoriesOf = ({ Items }: Schemas["QuickPasteWholeList"]): readonly Category[] =>
  Items.map(({ QuickPasteCatNum = 0, Description = "", DefaultForTypes = "", Notes }) => ({
    key: QuickPasteCatNum,
    name: Description,
    types: DefaultForTypes.split(",").filter(Boolean).map(Number),
    notes: Notes.map(({ QuickPasteNoteNum = 0, Abbreviation = "", Note: text = "" }) => ({
      key: QuickPasteNoteNum,
      abbreviation: Abbreviation,
      text,
    })),
  }));

export const requestOf = (categories: readonly Category[]): Schemas["QuickPasteWholeListUpdate"] => ({
  Items: categories.map(({ key, name, types: some, notes }) => ({
    ...(key && { QuickPasteCatNum: key }),
    Description: name,
    DefaultForTypes: some.join(","),
    Notes: notes.map((note) => ({
      ...(note.key && { QuickPasteNoteNum: note.key }),
      Note: note.text.replaceAll(/\r\n?|\n/g, "\r\n"),
      Abbreviation: note.abbreviation,
    })),
  })),
});

export const noteFault = ({ abbreviation }: Pick<Note, "abbreviation">): string | null =>
  abbreviation.includes("?")
    ? "Question mark not allowed in abbreviation. Use the question mark later when trying to insert a quick note."
    : abbreviation.includes("*")
      ? "Asterisk character not allowed in abbreviation. Use the asterisk later when trying to insert a quick note."
      : null;

const change = (all: readonly Category[], key: number, next: (one: Category) => Category) =>
  all.map((one) => (one.key === key ? next(one) : one));

/** The note in its category, new or changed. One that comes from another category stands last. */
export function withNote(all: readonly Category[], category: number, note: Note): readonly Category[] {
  const old = note.key ? all.find(({ notes }) => notes.some(({ key }) => key === note.key)) : undefined;
  if (old?.key === category)
    return change(all, category, (one) => ({
      ...one,
      notes: one.notes.map((other) => (other.key === note.key ? note : other)),
    }));
  const without = old ? withoutNote(all, note.key) : all;
  return change(without, category, (one) => ({ ...one, notes: [...one.notes, note] }));
}
export const withoutNote = (all: readonly Category[], key: number): readonly Category[] =>
  all.map((one) => ({ ...one, notes: one.notes.filter((note) => note.key !== key) }));

export const inOrder = (all: readonly Category[], category: number, keys: readonly number[]): readonly Category[] =>
  change(all, category, (one) => ({
    ...one,
    notes: keys.flatMap((key) => one.notes.filter((note) => note.key === key)),
  }));

const compare = (one: string, other: string) => one.localeCompare(other, "en-US");
export const alphabetized = (
  all: readonly Category[],
  category: number,
  by: "abbreviation" | "text",
): readonly Category[] =>
  change(all, category, (one) => ({ ...one, notes: one.notes.toSorted((a, b) => compare(a[by], b[by])) }));

export function movedCategory(all: readonly Category[], key: number, by: 1 | -1): readonly Category[] {
  const at = all.findIndex((one) => one.key === key);
  const next = [...all];
  next.splice(at + by, 0, ...next.splice(at, 1));
  return next;
}
