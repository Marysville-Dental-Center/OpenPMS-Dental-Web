// SPDX-License-Identifier: AGPL-3.0-or-later
// Prescription templates (FormRxDefEdit.cs, FormRxSetup.cs): what is saved of one, and what differs between several.
import type { Schemas } from "../../../api/types";

export type RxDef = Schemas["RxDef"];
type Whole = Schemas["RxDefWhole"];

/** `key` is the number of the row; a new one has a number below zero. */
export interface Alert {
  key: number;
  kind: "DiseaseDefNum" | "AllergyDefNum" | "MedicationNum";
  of: number;
  NotificationMsg: string;
  IsHighSignificance: boolean;
}
export interface RxDraft {
  Drug: string;
  Sig: string;
  Disp: string;
  Refills: string;
  Notes: string;
  PatientInstruction: string;
  IsControlled: boolean;
  IsProcRequired: boolean;
  RxCui: number;
  alerts: readonly Alert[];
}

const kinds = ["DiseaseDefNum", "AllergyDefNum", "MedicationNum"] as const;
export const draftOf = (row: Partial<RxDef>, alerts: Whole["Alerts"] = []): RxDraft => ({
  Drug: row.Drug ?? "",
  Sig: row.Sig ?? "",
  Disp: row.Disp ?? "",
  Refills: row.Refills ?? "",
  Notes: row.Notes ?? "",
  PatientInstruction: row.PatientInstruction ?? "",
  IsControlled: row.IsControlled ?? false,
  IsProcRequired: row.IsProcRequired ?? false,
  RxCui: row.RxCui ?? 0,
  alerts: alerts.flatMap((one) => {
    const kind = kinds.find((name) => one[name]);
    if (!kind) return [];
    return {
      key: one.RxAlertNum ?? 0,
      kind,
      of: one[kind] ?? 0,
      NotificationMsg: one.NotificationMsg ?? "",
      IsHighSignificance: one.IsHighSignificance ?? false,
    };
  }),
});

export const bodyOf = ({ alerts, ...draft }: RxDraft, key: number | null): Schemas["RxDefSave"] => ({
  ...(key !== null && { RxDefNum: key }),
  ...draft,
  Alerts: alerts.map(({ key: number, kind, of, ...rest }) => ({
    ...(number > 0 && { RxAlertNum: number }),
    [kind]: of,
    ...rest,
  })),
});

const compared = [
  ["Drug", "Prescription Drug Name"],
  ["Sig", "Prescription Pharmacist Directions"],
  ["Disp", "Prescription Amount to Dispense"],
  ["Refills", "Prescription Number of Refills"],
] as const;
/** What one of the others has, but otherwise than the one that stays. */
export const mismatches = (kept: RxDef, others: readonly RxDef[]): readonly string[] =>
  compared.flatMap(([name, text]) =>
    others.some((one) => (one[name] ?? "").trim() && one[name] !== kept[name]) ? [text] : [],
  );
