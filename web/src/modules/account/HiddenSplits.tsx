// SPDX-License-Identifier: AGPL-3.0-or-later
import { useMemo } from "react";
import { Grid } from "../../ui/grid/Grid";
import styles from "./Account.module.css";
import { type HiddenSplit, hiddenColumns, hiddenSplits } from "./hidden-splits";
import type { Lists } from "./lists";
import { inkOf } from "./looks";
import { useOpening } from "./opening";
import { Part, Whole } from "./Part";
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
  const columns = useMemo(() => hiddenColumns(lists, people), [lists, people]);
  const look = useMemo(() => inkOf(lists.colorFor("payment")), [lists]);
  if (rows.length === 0) return null;
  const isLeft = rows.at(-1)?.total !== 0;
  return (
    <Part
      title="Hidden Splits"
      actions={isLeft && <span className={styles.attention}>Payments Hidden on Account and Reports</span>}
    >
      <Whole>
        <Grid
          label="Payments Hidden on Account and Reports"
          rows={rows}
          columns={columns}
          rowKey={rowKey}
          rowLook={() => look}
          // The last column adds up from the first row on.
          isSortedOutside
          arrangement={unsorted}
          onOpen={() => open({ name: "Payment" })}
        />
      </Whole>
    </Part>
  );
}
const unsorted = {};
