// SPDX-License-Identifier: AGPL-3.0-or-later
import { useMemo } from "react";
import type { Schemas } from "../../api/types";
import { useToday } from "../../ui/dates";
import type { Column } from "../../ui/grid/arrange";
import { Grid } from "../../ui/grid/Grid";
import { autoOrthoActions } from "./actions";
import type { Lists } from "./lists";
import { openingOfOrtho, useOpening } from "./opening";
import { autoOrthoRows, type OrthoRow } from "./ortho";
import { ActionMenu, Part, Whole } from "./Part";

const columns: readonly Column<OrthoRow>[] = [
  { id: "label", head: "Field", width: 120, grow: 1, text: (row) => row.label, isWrapped: true },
  { id: "value", head: "Value", width: 120, grow: 1, text: (row) => row.value, isWrapped: true },
];
const rowKey = (row: OrthoRow) => row.key;
const rowLook = (row: OrthoRow) => row.look;

export function AutoOrtho({ answer, lists }: { answer: Schemas["AccountModule"]; lists: Lists }) {
  const open = useOpening();
  const today = useToday();
  const rows = useMemo(() => autoOrthoRows(answer, lists, today), [answer, lists, today]);
  return (
    <Part title="Auto Ortho" actions={<ActionMenu title="Actions for Auto Ortho" actions={autoOrthoActions} />}>
      <Whole>
        <Grid
          label="Auto Ortho"
          rows={rows}
          columns={columns}
          rowKey={rowKey}
          rowLook={rowLook}
          onOpen={(row) => open(openingOfOrtho(row))}
        />
      </Whole>
    </Part>
  );
}
