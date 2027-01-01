// SPDX-License-Identifier: AGPL-3.0-or-later
// What helps one to write in a note: the day, and the practice's Quick Paste Notes. The frame gives it (app/NoteTools.tsx), as it knows them.
// Without a frame, and in a patient's hands, a note is a plain field.
import { type ComponentType, createContext, type RefObject } from "react";

/** What a note is about. A category of Quick Paste Notes can be the first one for some of them (EnumQuickPasteType of the Windows app). */
export type NoteKind =
  | "Procedure"
  | "Appointment"
  | "CommLog"
  | "Adjustment"
  | "Claim"
  | "Email"
  | "InsPlan"
  | "Letter"
  | "MedicalSummary"
  | "ServiceNotes"
  | "MedicalHistory"
  | "MedicationEdit"
  | "MedicationPat"
  | "PatAddressNote"
  | "Payment"
  | "PayPlan"
  | "Query"
  | "Referral"
  | "Rx"
  | "FinancialNotes"
  | "ChartTreatment"
  | "MedicalUrgent"
  | "Statement"
  | "Recall"
  | "Popup"
  | "TxtMsg"
  | "Task"
  | "Schedule"
  | "TreatPlan"
  | "ClaimCustomTrack"
  | "AutoNotePrompt"
  | "Lab"
  | "Equipment"
  | "ProgramLink"
  | "Sheets";

export type NoteElement = HTMLTextAreaElement | HTMLInputElement;
export interface NoteHelpProps {
  field: RefObject<NoteElement | null>;
  kind: NoteKind | undefined;
  /** Only the keys: the page has the way for the mouse in a menu of its own (`askNoteHelp`). */
  isSilent?: boolean;
}
export type NoteAct = "date" | "quick";
/** From elsewhere, for the note in which somebody was last. */
export const askNoteHelp = (element: Element, act: NoteAct): boolean =>
  element.dispatchEvent(new CustomEvent("notehelp", { detail: act }));
export const NoteHelp = createContext<ComponentType<NoteHelpProps> | null>(null);
