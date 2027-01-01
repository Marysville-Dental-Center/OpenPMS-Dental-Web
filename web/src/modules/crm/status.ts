// SPDX-License-Identifier: AGPL-3.0-or-later
// What stands below the status of a contact who is a patient: whose chart it is, how it was found, and what can be put right about it
// (CrmStatusRow of the Windows app).
import { type Contact, oneLine, type Stage } from "./words";

const chartOf = ({ PatNum, PatientName }: Contact): string =>
  PatNum ? `${oneLine(PatientName, 200) || "a patient"}'s chart` : "";

export function patientLine(contact: Contact): string {
  const { Stage, LinkedHow } = contact;
  const chart = chartOf(contact);
  if (Stage === "NewPatient") {
    if (!chart) return "New patient (no chart linked yet).";
    return LinkedHow === "AutoBooked"
      ? `New patient: booked on ${chart} (found automatically).`
      : `New patient: on ${chart}.`;
  }
  if (Stage !== "ExistingPatient") return "";
  if (!chart) return "Already a patient.";
  return LinkedHow === "AutoMatched" || LinkedHow === "AutoBooked"
    ? `Already a patient: this number is on ${chart} (found automatically).`
    : `Already a patient: ${chart}.`;
}

/** For a contact with a chart whom the status doesn't call a patient. */
export function chartLine(contact: Contact): string {
  const chart = chartOf(contact);
  if (!chart) return "";
  const how: Partial<Record<NonNullable<Contact["LinkedHow"]>, string>> = {
    Created: "created from the CRM",
    Linked: "linked by staff",
    AutoBooked: "found when they booked",
    AutoMatched: "found by the number",
  };
  const found = contact.LinkedHow ? how[contact.LinkedHow] : undefined;
  return `On ${chart}${found ? `, ${found}` : ""}.`;
}

export interface Correction {
  text: string;
  stage: Stage;
}

export function correctionsOf({ Stage, LinkedHow }: Contact): readonly Correction[] {
  if (Stage === "NewPatient") return [{ text: "It was already a patient", stage: "ExistingPatient" }];
  if (Stage !== "ExistingPatient") return [];
  return [
    { text: "They're a new patient we won", stage: "NewPatient" },
    {
      text:
        LinkedHow === "AutoMatched"
          ? "Someone new calling from that number? Make them a Lead"
          : "Not a patient after all? Make them a Lead",
      stage: "Lead",
    },
  ];
}
