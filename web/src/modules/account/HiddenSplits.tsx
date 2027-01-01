// SPDX-License-Identifier: AGPL-3.0-or-later
import { useMemo } from "react";
import { Grid } from "../../ui/grid/Grid";
import { fitted } from "../../ui/grid/widths";
import { Mark } from "../../ui/Mark";
import { type HiddenSplit, hiddenColumns, hiddenSplits } from "./hidden-splits";
import type { Lists } from "./lists";
import { openingOfPayment, useOpening } from "./opening";
import { List, Part } from "./Part";
import type { People } from "./words";

const rowKey = (row: HiddenSplit) => row.SplitNum;

/** Nothing when there are none. */
export function HiddenSplits({
  splits,
  lists,
  people,
}: {
  splits: Parameters<typeof hiddenSplits>[0];
  lists: Lists;
  people: People;
}) {
  const open = useOpening();
  const rows = useMemo(() => hiddenSplits(splits), [splits]);
  const columns = useMemo(() => fitted(hiddenColumns(lists, people), rows), [lists, people, rows]);
  if (rows.length === 0) return null;
  const isLeft = rows.at(-1)?.total !== 0;
  return (
    <Part
      title="Hidden Splits"
      actions={isLeft && <Mark kind="attention">Payments Hidden on Account and Reports</Mark>}
    >
      <List>
        <Grid
          label="Payments Hidden on Account and Reports"
          rows={rows}
          columns={columns}
          rowKey={rowKey}
          // The last column adds up from the first row on.
          keepsOrder
          startsCompact
          onOpen={(row) => open(openingOfPayment(row))}
        />
      </List>
    </Part>
  );
}
