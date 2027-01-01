// SPDX-License-Identifier: AGPL-3.0-or-later
import { useMemo } from "react";
import type { Schemas } from "../../api/types";
import type { Column } from "../../ui/grid/arrange";
import { Grid } from "../../ui/grid/Grid";
import type { Lists } from "./lists";
import { useOpening } from "./opening";
import { Part, Whole } from "./Part";
import { type InfoRow, patientInformation } from "./patient-information";

const columns: readonly Column<InfoRow>[] = [
  { id: "label", head: "Field", width: 80, grow: 1, text: (row) => row.label, isWrapped: true },
  { id: "value", head: "Value", width: 150, grow: 2, text: (row) => row.value, isWrapped: true },
];
const rowKey = (row: InfoRow) => row.key;
const rowLook = (row: InfoRow) => row.look;

/** Nothing, unless the practice has chosen what to show here. */
export function PatientInformation({ answer, lists }: { answer: Schemas["AccountModule"]; lists: Lists }) {
  const open = useOpening();
  const rows = useMemo(() => patientInformation(answer, lists), [answer, lists]);
  if (rows.length === 0) return null;
  return (
    <Part title="Patient Information">
      <Whole>
        <Grid
          label="Patient Information"
          rows={rows}
          columns={columns}
          rowKey={rowKey}
          rowLook={rowLook}
          onOpen={({ kind, label }) =>
            open(
              kind === "field"
                ? { name: label }
                : { name: "Patient Information", address: `/patients/${answer.PatNum}/family` },
            )
          }
        />
      </Whole>
    </Part>
  );
}
