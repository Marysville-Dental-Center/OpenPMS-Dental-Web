// SPDX-License-Identifier: AGPL-3.0-or-later
import { useMemo } from "react";
import type { Schemas } from "../../api/types";
import { CheckField } from "../../ui/Field";
import { Grid } from "../../ui/grid/Grid";
import { orthoCaseActions } from "./actions";
import { useOpening } from "./opening";
import { type OrthoCase, orthoCaseColumns, orthoCasesShown } from "./ortho";
import { ActionMenu, Part, Whole } from "./Part";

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
  return (
    <Part
      title="Ortho Cases"
      actions={
        <>
          <CheckField label="Hide Inactive Ortho Cases" checked={hidesInactive} onChange={onHideInactive} />
          <ActionMenu title="Actions for Ortho Cases" actions={orthoCaseActions} />
        </>
      }
    >
      <Whole>
        <Grid
          label="Ortho Cases"
          rows={rows}
          columns={orthoCaseColumns}
          rowKey={rowKey}
          onOpen={() => open({ name: "Ortho Case" })}
          empty={answer.IsFamily ? "They show for one patient, not for the whole family." : "No ortho cases."}
        />
      </Whole>
    </Part>
  );
}
