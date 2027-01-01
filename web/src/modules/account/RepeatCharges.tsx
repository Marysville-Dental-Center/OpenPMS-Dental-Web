// SPDX-License-Identifier: AGPL-3.0-or-later
import { useMemo } from "react";
import { Grid } from "../../ui/grid/Grid";
import { fitted } from "../../ui/grid/widths";
import type { Action } from "./actions";
import type { Lists } from "./lists";
import { Add, List, Part, ticked } from "./Part";
import { inTurn, type RepeatCharge, repeatColumns, repeatTitle } from "./repeat-charges";

const rowKey = (row: RepeatCharge) => row.RepeatChargeNum ?? 0;

export function RepeatCharges({
  charges,
  billingDay,
  lists,
  action,
  onAdd,
  onOpen,
}: {
  charges: readonly RepeatCharge[] | undefined;
  billingDay: number | undefined;
  lists: Lists;
  /** Makes one. Nothing where the practice doesn't use them: then the section shows only when there are some. */
  action: Action | undefined;
  onAdd: () => void;
  onOpen: (RepeatChargeNum: number) => void;
}) {
  const rows = useMemo(() => inTurn(charges), [charges]);
  const columns = useMemo(() => ticked(fitted(repeatColumns(lists), rows), "Enabled"), [lists, rows]);
  if (rows.length === 0 && !action) return null;
  return (
    <Part
      title={repeatTitle(lists, billingDay)}
      actions={<Add action={action} onPress={onAdd} />}
      none={rows.length === 0 && "No repeating charge yet."}
    >
      <List>
        <Grid
          label="Repeat Charges"
          rows={rows}
          columns={columns}
          rowKey={rowKey}
          startsCompact
          onOpen={(row) => onOpen(rowKey(row))}
        />
      </List>
    </Part>
  );
}
