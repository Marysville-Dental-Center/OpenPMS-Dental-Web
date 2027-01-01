// SPDX-License-Identifier: AGPL-3.0-or-later
// A laboratory as its panel has it: its texts, its slip, and how many days each kind of work takes.
import type { Operations } from "../../api/types";
import type { Faults } from "../../app/form";
import type { Laboratory, Turnaround } from "./cases";

export const texts = [
  ["Description", "Description"],
  ["Phone", "Phone"],
  ["WirelessPhone", "Wireless Phone"],
  ["Address", "Address"],
  ["City", "City"],
  ["State", "State"],
  ["Zip", "Zip"],
  ["Email", "Email"],
] as const;
type Text = (typeof texts)[number][0];

/** Days as they are typed: a number, or nothing. */
export interface Service {
  LabTurnaroundNum: number | null;
  Description: string;
  DaysPublished: string;
  DaysActual: string;
}
export interface LaboratoryFields extends Record<Text, string> {
  Notes: string;
  Slip: number | null;
  IsHidden: boolean;
  Turnarounds: readonly Service[];
}
const days = (number: number | undefined) => (number ? String(number) : "");
export const fieldsOfLab = (one: Laboratory & { Turnarounds?: readonly Turnaround[] }): LaboratoryFields => ({
  ...(Object.fromEntries(texts.map(([field]) => [field, one[field] ?? ""])) as Record<Text, string>),
  Notes: one.Notes ?? "",
  Slip: one.Slip || null,
  IsHidden: one.IsHidden ?? false,
  Turnarounds: (one.Turnarounds ?? []).map((each) => ({
    LabTurnaroundNum: each.LabTurnaroundNum ?? null,
    Description: each.Description ?? "",
    DaysPublished: days(each.DaysPublished),
    DaysActual: days(each.DaysActual),
  })),
});

const isNumber = (text: string) => /^\d{0,4}$/.test(text.trim());
/** In the words of the old window for one service. */
export function serviceFault({ Description, DaysPublished, DaysActual }: Service): string | null {
  if (!isNumber(DaysPublished) || !isNumber(DaysActual)) return "Days are whole numbers.";
  if (!Number(DaysActual)) return "Actual Days cannot be zero.";
  return Description.trim() ? null : "Please enter a description.";
}
export const labFaults = (mine: LaboratoryFields): Faults<LaboratoryFields> => ({
  Description: mine.Description.trim() ? null : "Description cannot be blank.",
  Turnarounds: mine.Turnarounds.map(serviceFault).find(Boolean) ?? null,
});

/** Every service has to be named, or the API deletes it. */
export const servicesBody = (services: readonly Service[]): Operations["saveLaboratory"]["Body"]["Turnarounds"] =>
  services.map(({ LabTurnaroundNum, Description, DaysPublished, DaysActual }) => ({
    ...(LabTurnaroundNum && { LabTurnaroundNum }),
    Description: Description.trim(),
    DaysPublished: Number(DaysPublished),
    DaysActual: Number(DaysActual),
  }));
export const newService: Service = { LabTurnaroundNum: null, Description: "", DaysPublished: "", DaysActual: "" };
