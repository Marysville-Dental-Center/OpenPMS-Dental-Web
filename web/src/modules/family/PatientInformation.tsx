// SPDX-License-Identifier: AGPL-3.0-or-later
import { useCallback, useMemo } from "react";
import { Button } from "../../ui/Button";
import type { Column } from "../../ui/grid/arrange";
import { Grid } from "../../ui/grid/Grid";
import { MenuButton, type MenuEntries } from "../../ui/Menu";
import { type Locks, laterEntry, useLocks } from "./later";
import { useLinks } from "./links";
import { Part, Whole } from "./Part";
import type { InfoRow } from "./patient-rows";

const columns: readonly Column<InfoRow>[] = [
  { id: "label", head: "Field", width: 110, text: (row) => row.label, isWrapped: true },
  { id: "value", head: "Value", width: 150, grow: 1, text: (row) => row.value, isWrapped: true },
];
const rowKey = (row: InfoRow) => row.key;
const rowLook = (row: InfoRow) => row.look;

const opens: Partial<Record<InfoRow["kind"], string>> = {
  referral: "Open referrals",
  payorTypes: "Open payor types",
  field: "Edit this field",
};

/** What can be done with one row, or with all of them. */
function entriesFor(rows: readonly InfoRow[], locks: Locks): MenuEntries {
  const ssn = rows.find((row) => row.kind === "ssn");
  return [
    ...(ssn ? [laterEntry(`View ${ssn.label || "SS#"}`, locks.ssn)] : []),
    ...(rows.some((row) => row.kind === "birthdate") ? [laterEntry("View DOB", locks.birthdate)] : []),
    ...rows.flatMap(({ call }) => (call ? [laterEntry(`Call ${call.whom} ${call.number}`, { icon: "call" })] : [])),
  ];
}

export function PatientInformation({ rows }: { rows: readonly InfoRow[] }) {
  const links = useLinks();
  const locks = useLocks();
  const menu = useCallback(
    (chosen: readonly InfoRow[]): MenuEntries => [
      ...chosen.slice(0, 1).map((row) => {
        const own = opens[row.kind];
        return own ? laterEntry(own) : laterEntry("Edit patient", { icon: "edit", ...locks.edit });
      }),
      ...entriesFor(chosen, locks),
      ...links(chosen.map((row) => row.value)),
    ],
    [links, locks],
  );
  const all = useMemo<MenuEntries>(
    () => [...entriesFor(rows, locks), laterEntry("Payor types"), laterEntry("Workflow history", { icon: "history" })],
    [rows, locks],
  );
  return (
    <Part
      title="Patient Information"
      actions={
        <>
          <Button icon="edit" {...locks.edit}>
            Edit patient
          </Button>
          <MenuButton kind="subtle" icon="more" iconOnly entries={all}>
            More for patient information
          </MenuButton>
        </>
      }
    >
      <Whole>
        <Grid label="Patient Information" rows={rows} columns={columns} rowKey={rowKey} rowLook={rowLook} menu={menu} />
      </Whole>
    </Part>
  );
}
