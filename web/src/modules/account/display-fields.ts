// SPDX-License-Identifier: AGPL-3.0-or-later
// Which fields and columns the practice shows, from its Display Fields. To be exchanged for the shared part of `app` when that is there.
import type { ListRows } from "../../app/lists";
import { usualServiceFields } from "../../app/service-dates";

export type DisplayField = Pick<
  ListRows["DisplayFields"],
  "InternalName" | "Description" | "DescriptionOverride" | "ColumnWidth"
>;

const field = (InternalName: string, ColumnWidth = 0): DisplayField => ({
  InternalName,
  Description: "",
  DescriptionOverride: "",
  ColumnWidth,
});

/** What shows where the practice has no list of its own. */
const defaults = {
  AccountModule: [
    field("Date", 70),
    field("Patient", 100),
    field("Prov", 40),
    field("Code", 46),
    field("Tth", 27),
    field("Description", 264),
    field("Charges", 60),
    field("Credits", 60),
    field("Balance", 60),
  ],
  AccountPatientInformation: [],
  LimitedCustomStatement: [
    field("Date", 70),
    field("Patient", 100),
    field("Guarantor", 100),
    field("Prov", 40),
    field("Code", 46),
    field("Tth", 27),
    field("Description", 264),
    field("Charges", 60),
    field("Credits", 60),
  ],
  AccountModuleServiceDateView: usualServiceFields,
};

/** The practice's own list, or the usual one. */
export function displayFields(
  rows: readonly ListRows["DisplayFields"][],
  category: keyof typeof defaults,
): readonly DisplayField[] {
  const own = rows.filter((row) => row.Category === category);
  return own.length > 0 ? own.toSorted((one, other) => one.ItemOrder - other.ItemOrder) : defaults[category];
}

export const headOf = (one: DisplayField): string =>
  one.DescriptionOverride?.trim() || one.Description?.trim() || one.InternalName;
