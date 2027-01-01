// SPDX-License-Identifier: AGPL-3.0-or-later
import { useMemo } from "react";
import { Grid } from "../../ui/grid/Grid";
import type { Lists } from "./lists";
import { useOpening } from "./opening";
import { Part, Whole } from "./Part";
import { inTurn, type RepeatCharge, repeatColumns, repeatTitle } from "./repeat-charges";

const rowKey = (row: RepeatCharge) => row.RepeatChargeNum ?? 0;

/** Nothing when there are none. */
export function RepeatCharges({
  charges,
  billingDay,
  lists,
}: {
  charges: readonly RepeatCharge[] | undefined;
  billingDay: number | undefined;
  lists: Lists;
}) {
  const open = useOpening();
  const rows = useMemo(() => inTurn(charges), [charges]);
  const columns = useMemo(() => repeatColumns(lists), [lists]);
  if (rows.length === 0) return null;
  return (
    <Part title={repeatTitle(lists, billingDay)}>
      <Whole>
        <Grid
          label="Repeat Charges"
          rows={rows}
          columns={columns}
          rowKey={rowKey}
          onOpen={() => open({ name: "Repeating Charge" })}
        />
      </Whole>
    </Part>
  );
}
