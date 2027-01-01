// SPDX-License-Identifier: AGPL-3.0-or-later
import { useMemo } from "react";
import type { Schemas } from "../../api/types";
import { useRights } from "../../app/rights";
import { useToday } from "../../ui/dates";
import type { Column } from "../../ui/grid/arrange";
import { Grid } from "../../ui/grid/Grid";
import { MenuButton } from "../../ui/Menu";
import { asMenu, autoOrthoActions } from "./actions";
import type { Lists } from "./lists";
import { openingOfOrtho, useOpening } from "./opening";
import { autoOrthoRows, type OrthoRow } from "./ortho";
import { List, Part, striped } from "./Part";

const own: readonly Column<OrthoRow>[] = [
  { id: "label", head: "Field", width: 120, grow: 1, text: (row) => row.label, isWrapped: true },
  { id: "value", head: "Value", width: 120, grow: 1, text: (row) => row.value, isWrapped: true },
];
const columns = striped(own, (row) => row.strip);
const rowKey = (row: OrthoRow) => row.key;
const rowLook = (row: OrthoRow) => row.look;

export function AutoOrtho({ answer, lists }: { answer: Schemas["AccountModule"]; lists: Lists }) {
  const open = useOpening();
  const today = useToday();
  const { missing } = useRights();
  const rows = useMemo(() => autoOrthoRows(answer, lists, today), [answer, lists, today]);
  return (
    <Part
      title="Auto Ortho"
      actions={
        <MenuButton entries={asMenu(autoOrthoActions, missing)} icon="more" iconOnly>
          More for Auto Ortho
        </MenuButton>
      }
    >
      <List>
        <Grid
          label="Auto Ortho"
          rows={rows}
          columns={columns}
          rowKey={rowKey}
          rowLook={rowLook}
          startsCompact
          keepsOrder
          onOpen={(row) => open(openingOfOrtho(row))}
        />
      </List>
    </Part>
  );
}
