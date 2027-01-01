// SPDX-License-Identifier: AGPL-3.0-or-later
// Who signs in a box. It is kept as the ending of the box's name for reports.
import type { Draft, FieldDef } from "./draft";

export type Signer = "patient" | "dentist" | "witness" | "staff";
export const signers: readonly { value: Signer; text: string }[] = [
  { value: "patient", text: "The patient" },
  { value: "dentist", text: "The dentist" },
  { value: "witness", text: "A witness" },
  { value: "staff", text: "The staff" },
];
const ending = /_(dentist|witness|staff)_signature$/;
export const signerOf = ({ ReportableName = "" }: FieldDef): Signer =>
  (ending.exec(ReportableName)?.[1] as Signer | undefined) ?? "patient";

/** What stands before the ending where the box had no name of its own. */
const plain = "sheet";
/** The name for reports of a box that this one signs. What stood before the ending stays. */
export function nameFor({ ReportableName = "" }: FieldDef, signer: Signer): string {
  const before = ReportableName.replace(ending, "");
  if (signer === "patient") return before === plain ? "" : before;
  return `${before || plain}_${signer}_signature`;
}

/** In which languages the patient will be asked to sign several boxes, by their first box. */
export function allForPatient({ items }: Draft): readonly string[] {
  const boxes = items.filter(({ field }) => field.FieldType === "SigBox" || field.FieldType === "SigBoxPractice");
  const languages = new Set(boxes.map(({ field }) => field.Language ?? ""));
  return [...languages].flatMap((language) => {
    const some = boxes.filter(({ field }) => (field.Language ?? "") === language);
    const isPatients = some.every(({ field }) => field.FieldType === "SigBox" && signerOf(field) === "patient");
    return isPatients && some.length > 1 && some[0] ? [some[0].key] : [];
  });
}
