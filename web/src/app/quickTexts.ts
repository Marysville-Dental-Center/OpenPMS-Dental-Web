// SPDX-License-Identifier: AGPL-3.0-or-later
// Quick Paste Notes at a note: which category comes first, and what an abbreviation stands for (QuickPasteCats.cs, TextRich.xaml.cs).
import type { NoteKind } from "../ui/noteHelp";
import type { Lists } from "./lists";

/** In the order of their numbers, which are what is stored. */
export const kindNames = [
  "None Procedure Appointment CommLog Adjustment Claim Email InsPlan Letter MedicalSummary ServiceNotes MedicalHistory",
  "MedicationEdit MedicationPat PatAddressNote Payment PayPlan Query Referral Rx FinancialNotes ChartTreatment",
  "MedicalUrgent Statement Recall Popup TxtMsg Task Schedule TreatPlan ClaimCustomTrack AutoNotePrompt JobManager ReadOnly",
  "Lab Equipment Etrans834Import InCaseOfEmergency ProviderSearchFilter ProgramLink PhoneEmpDefaultStatus WebChat FAQ Sheets",
]
  .join(" ")
  .split(" ");

export type QuickLists = Lists<"QuickPasteCats" | "QuickPasteNotes">;
type Category = QuickLists["QuickPasteCats"][number];
export type QuickNote = QuickLists["QuickPasteNotes"][number];

const inOrder = <T extends { ItemOrder: number }>(rows: readonly T[]): readonly T[] =>
  rows.toSorted((one, other) => one.ItemOrder - other.ItemOrder);

/** All categories with their notes, each in its order. */
export const shelvesOf = (lists: QuickLists): readonly { category: Category; notes: readonly QuickNote[] }[] => {
  const notes = inOrder(lists.QuickPasteNotes);
  return inOrder(lists.QuickPasteCats).map((category) => ({
    category,
    notes: notes.filter(({ QuickPasteCatNum }) => QuickPasteCatNum === category.QuickPasteCatNum),
  }));
};
export type Shelves = ReturnType<typeof shelvesOf>;

/** The categories for this kind of note; where the practice has chosen none, the first one. */
export function shelvesFor(shelves: Shelves, kind: NoteKind | undefined): Shelves {
  const number = kind && String(kindNames.indexOf(kind));
  const own = shelves.filter(({ category }) => number && category.DefaultForTypes.split(",").includes(number));
  return own.length > 0 ? own : shelves.slice(0, 1);
}

/** The first abbreviation in it, `?nc`, that stands by itself, and the words that it stands for. */
export function expansionIn(
  text: string,
  notes: readonly QuickNote[],
): { from: number; to: number; words: string } | null {
  for (const { Abbreviation, Note } of notes) {
    if (!Abbreviation) continue;
    const own = Abbreviation.replaceAll(/[\\^$.*+?()[\]{}|/]/g, "\\$&");
    const found = new RegExp(`(?<=^|[^\\p{L}\\p{N}_])\\?${own}(?=$|[^\\p{L}\\p{N}_])`, "u").exec(text);
    if (found) return { from: found.index, to: found.index + found[0].length, words: Note };
  }
  return null;
}

/** One line of it, for the list. */
export const lineOf = (text: string): string => text.replaceAll(/\s+/g, " ").trim();

/** Those in which every typed word stands, in the abbreviation or in the text. */
export function foundIn(notes: readonly QuickNote[], typed: string): readonly QuickNote[] {
  const words = typed.toLowerCase().split(/\s+/).filter(Boolean);
  return notes.filter((one) => {
    const all = `?${one.Abbreviation} ${one.Note}`.toLowerCase();
    return words.every((word) => all.includes(word));
  });
}
