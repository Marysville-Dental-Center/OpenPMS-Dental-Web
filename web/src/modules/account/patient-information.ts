// SPDX-License-Identifier: AGPL-3.0-or-later
// What the practice wants to see of the patient beside the account (docs/pages/account.md, 1.3). Nothing, unless it has chosen something.
import type { Schemas } from "../../api/types";
import type { Look } from "../../ui/grid/arrange";
import { headOf } from "./display-fields";
import type { Lists } from "./lists";
import { fieldWithoutDefinition } from "./looks";
import { currency } from "./words";

type Answer = Schemas["AccountModule"];

export interface InfoRow {
  key: string;
  label: string;
  value: string;
  kind: "patient" | "field";
  look?: Look;
}

export function fieldValue(type: string | undefined, value: string): string {
  if (type === "Checkbox") return value === "1" ? "X" : "";
  if (type !== "Currency" || value.trim() === "") return value;
  const number = Number(value.replace(/[$,\s]/g, ""));
  return Number.isFinite(number) ? currency(Math.round(number * 100)) : value;
}

function fieldRows({ PatFields = [] }: Answer, lists: Lists): readonly InfoRow[] {
  const all = lists.all("PatFieldDefs").toSorted((one, other) => one.ItemOrder - other.ItemOrder);
  const hiddenHere = new Set(
    lists
      .all("FieldDefLinks")
      .filter((link) => link.FieldDefType === "Patient" && link.FieldLocation === "Account")
      .map((link) => link.FieldDefNum),
  );
  const rows = all
    .filter((def) => !def.IsHidden && def.FieldType !== "InCaseOfEmergency" && !hiddenHere.has(def.PatFieldDefNum))
    .map((def): InfoRow => {
      const value = PatFields.find((one) => one.FieldName === def.FieldName)?.FieldValue ?? "";
      return {
        key: `field ${def.PatFieldDefNum}`,
        label: def.FieldName,
        value: fieldValue(def.FieldType, value),
        kind: "field",
      };
    });
  if (!lists.isOn("DisplayRenamedPatFields")) return rows;
  // Of a field that was renamed or hidden, or is gone. Not what is hidden only at this place.
  const known = new Set(all.filter((def) => !def.IsHidden).map((def) => def.FieldName));
  const left = PatFields.filter((one) => one.FieldValue && !known.has(one.FieldName ?? ""));
  return [
    ...rows,
    ...left.map(
      (one): InfoRow => ({
        key: `value ${one.PatFieldNum}`,
        label: one.FieldName ?? "",
        value: one.FieldValue ?? "",
        kind: "field",
        look: fieldWithoutDefinition(),
      }),
    ),
  ];
}

export const hasPatFields = (lists: Lists): boolean =>
  lists.fields("AccountPatientInformation").some((field) => field.InternalName === "PatFields");

export function patientInformation(answer: Answer, lists: Lists): readonly InfoRow[] {
  const patient = answer.Family?.Members.find((one) => one.PatNum === answer.PatNum);
  return lists.fields("AccountPatientInformation").flatMap((field): readonly InfoRow[] => {
    if (field.InternalName === "PatFields") return fieldRows(answer, lists);
    const value = field.InternalName === "Billing Type" ? lists.defName(patient?.BillingType) : "";
    return [{ key: field.InternalName, label: headOf(field), value, kind: "patient" }];
  });
}
