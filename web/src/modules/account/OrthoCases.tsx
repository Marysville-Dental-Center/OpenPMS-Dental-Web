// SPDX-License-Identifier: AGPL-3.0-or-later
import { useMemo, useState } from "react";
import type { Schemas } from "../../api/types";
import { CheckField } from "../../ui/Field";
import { Grid } from "../../ui/grid/Grid";
import type { Key } from "../../ui/grid/select";
import { orthoCaseActions } from "./actions";
import { useOpening } from "./opening";
import { type OrthoCase, orthoCaseColumns, orthoCasesShown } from "./ortho";
import { ActionButton, List, Part, ticked } from "./Part";

const columns = ticked(orthoCaseColumns, "Active", "Transfer");
const rowKey = (row: OrthoCase) => row.OrthoCaseNum ?? 0;

export function OrthoCases({
  answer,
  hidesInactive,
  onHideInactive,
}: {
  answer: Schemas["AccountModule"];
  hidesInactive: boolean;
  onHideInactive: (hides: boolean) => void;
}) {
  const open = useOpening();
  const rows = useMemo(() => orthoCasesShown(answer, hidesInactive), [answer, hidesInactive]);
  const [selected, setSelected] = useState<ReadonlySet<Key>>(new Set());
  const actions = orthoCaseActions({
    hasActive: (answer.Ortho?.OrthoCases ?? []).some((one) => one.IsActive),
    hasSelected: rows.some((row) => selected.has(rowKey(row))),
  });
  return (
    <Part
      title="Ortho Cases"
      actions={
        <>
          <CheckField label="Hide Inactive Ortho Cases" checked={hidesInactive} onChange={onHideInactive} />
          {actions.map((one) => (
            <ActionButton key={one.id} action={one} />
          ))}
        </>
      }
      foot="One case is active at a time. Make Active does this for the selected case; Add Ortho Case is open once no case is active."
      none={
        rows.length === 0 &&
        (answer.IsFamily ? "They show for one patient, not for the whole family." : "No ortho case yet.")
      }
    >
      <List>
        <Grid
          label="Ortho Cases"
          rows={rows}
          columns={columns}
          rowKey={rowKey}
          selected={selected}
          onSelect={(next) => setSelected(next)}
          onOpen={() => open({ name: "Ortho Case" })}
        />
      </List>
    </Part>
  );
}
