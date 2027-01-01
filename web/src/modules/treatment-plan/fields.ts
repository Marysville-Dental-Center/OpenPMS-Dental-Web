// SPDX-License-Identifier: AGPL-3.0-or-later
// Which columns the procedures have: those that the practice chose, without what doesn't fit the plan and what the boxes take away
// (FillMainDisplay of the Windows app).
import type { Schemas } from "../../api/types";
import type { Boxes } from "./boxes";
import type { Field } from "./lists";

/** What shows unless the practice chose otherwise, and how wide. */
const usual: readonly (readonly [name: string, width: number])[] = [
  ["Done", 52],
  ["Priority", 72],
  ["Tth", 34],
  ["Surf", 46],
  ["Code", 54],
  ["Sub", 34],
  ["Description", 150],
  ["Fee", 58],
  ["Allowed", 62],
  ["Pri Ins", 58],
  ["Sec Ins", 60],
  ["DPlan", 58],
  ["Discount", 70],
  ["Pat", 58],
];

/** What can be there besides. */
const further: readonly (readonly [name: string, width: number])[] = [
  ["Prognosis", 72],
  ["Dx", 36],
  ["Abbr", 110],
  ["Tax Est", 62],
  ["Prov", 54],
  ["DateTP", 78],
  ["Clinic", 54],
  ["Appt", 42],
  ["Cat% UCR", 84],
];

/** No column is narrower than what it has to show: in the Windows app the letters and the room beside them are smaller. */
const least = new Map([...usual, ...further]);

const titles: Readonly<Record<string, string>> = { "Cat% UCR": "Cat% Std Fee" };

/** The practice's columns. Predet isn't among them yet: it belongs to the predeterminations. */
export function chosenFields(fields: readonly Field[]): readonly Field[] {
  const chosen = fields.length > 0 ? fields : usual.map(([name, width]) => ({ name, title: "", width }));
  return chosen
    .filter(({ name }) => least.has(name))
    .map(({ name, title, width }) => ({
      name,
      title: title || titles[name] || name,
      width: Math.max(width, least.get(name) ?? 0),
    }));
}

const has = (fields: readonly Field[], name: string) => fields.some((field) => field.name === name);
export const hasTaxColumn = (fields: readonly Field[]): boolean => has(fields, "Tax Est");
export const hasBothFees = (fields: readonly Field[]): boolean => has(fields, "Cat% UCR") && has(fields, "Fee");

/** By the type of the plan and not by what the patient has now: so an old saved plan keeps its columns. */
export function shownFields(
  fields: readonly Field[],
  type: Schemas["TreatPlanType"],
  boxes: Pick<Boxes, "fees" | "insurance" | "discount">,
): readonly Field[] {
  const isThere: Readonly<Record<string, boolean>> = {
    Fee: boxes.fees,
    Allowed: boxes.insurance && type === "Insurance",
    "Pri Ins": boxes.insurance && type === "Insurance",
    "Sec Ins": boxes.insurance && type === "Insurance",
    DPlan: boxes.insurance && type === "Discount",
    Discount: boxes.discount,
    Pat: boxes.insurance || boxes.discount || hasTaxColumn(fields),
  };
  return fields.filter(({ name }) => isThere[name] ?? true);
}
