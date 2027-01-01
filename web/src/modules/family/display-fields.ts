// SPDX-License-Identifier: AGPL-3.0-or-later
// Which fields and columns the practice shows, from its Display Fields. To be exchanged for the shared part of `app` when that is there.
import type { ListRows } from "../../app/lists";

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
  PatientInformation: [
    "Last",
    "First",
    "Middle",
    "Preferred",
    "Preferred Pronoun",
    "Title",
    "Salutation",
    "Status",
    "Gender",
    "Position",
    "Birthdate",
    "Age",
    "SS#",
    "Address",
    "Address2",
    "City",
    "State",
    "Zip",
    "Hm Phone",
    "Wk Phone",
    "Wireless Ph",
    "E-mail",
    "Contact Method",
    "ABC0",
    "Billing Type",
    "Primary Provider",
    "Sec. Provider",
    "Payor Types",
    "Language",
    // Not "Referrals": they have a section of their own.
    "Addr/Ph Note",
    "PatFields",
    "Pat Restrictions",
    "ICE Name",
    "ICE Phone",
  ].map((name) => field(name)),
  FamilyRecallGrid: [field("Type", 90), field("Due Date", 80), field("Sched Date", 80), field("Notes", 255)],
  SuperFamilyGridCols: [field("Name", 280), field("Stmt", 50)],
};

/** The practice's own list, or the usual one. */
export function displayFields(
  rows: readonly ListRows["DisplayFields"][],
  category: keyof typeof defaults,
): readonly DisplayField[] {
  const own = rows.filter((row) => row.Category === category);
  return own.length > 0 ? own.toSorted((one, other) => one.ItemOrder - other.ItemOrder) : defaults[category];
}
