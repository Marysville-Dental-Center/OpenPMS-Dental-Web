// SPDX-License-Identifier: AGPL-3.0-or-later
// The list of procedures, with a subtotal below each priority and the totals at its foot.
import { useCallback, useMemo, useState } from "react";
import { type Arrangement, sorted } from "../../ui/grid/arrange";
import { Grid } from "../../ui/grid/Grid";
import type { Key } from "../../ui/grid/select";
import type { MenuEntries } from "../../ui/Menu";
import type { Boxes } from "./boxes";
import { columnsOf, narrowColumns } from "./columns";
import { readableInk } from "./ink";
import type { Field, Lists } from "./lists";
import { type ProcedureRow, type ShownRow, sumOf, withSubtotals } from "./rows";

const rowKey = (row: ShownRow) => row.key;
const isSum = (row: ShownRow) => row.isSum;

export function Procedures({
  rows,
  fields,
  boxes,
  lists,
  selected,
  onSelect,
  onOpen,
  menu,
  isTablet,
  empty,
}: {
  rows: readonly ProcedureRow[];
  fields: readonly Field[];
  boxes: Pick<Boxes, "subtotals" | "totals">;
  lists: Lists;
  selected: ReadonlySet<Key>;
  onSelect: (selected: ReadonlySet<Key>) => void;
  onOpen: (row: ProcedureRow) => void;
  menu: (rows: readonly ProcedureRow[]) => MenuEntries;
  isTablet: boolean;
  empty: React.ReactNode;
}) {
  const [arrangement, setArrangement] = useState<Arrangement>({});
  const [opened, setOpened] = useState<ReadonlySet<Key>>(new Set());

  const columns = useMemo(() => {
    const sum = sumOf(rows);
    return columnsOf(fields, {
      priority: (row) => lists.priorities.get(row.Priority ?? 0)?.name ?? "",
      largest: sum,
      total: boxes.totals && rows.length > 0 ? sum : null,
    });
  }, [fields, lists, boxes.totals, rows]);
  // A click on a head sorts within a priority, also while no subtotals show: the order of the priorities is the plan.
  const shown = useMemo(() => {
    const all = sorted(withSubtotals(rows), columns, arrangement.sorting, isSum);
    return boxes.subtotals ? all : all.filter((row) => !row.isSum);
  }, [rows, columns, arrangement.sorting, boxes.subtotals]);

  const narrow = useMemo(() => {
    const toggle = (key: Key) =>
      setOpened((before) => {
        const next = new Set(before);
        if (!next.delete(key)) next.add(key);
        return next;
      });
    return isTablet ? narrowColumns(columns, opened, toggle) : null;
  }, [isTablet, columns, opened]);

  const rowLook = useCallback(
    (row: ShownRow) => {
      const color = lists.priorities.get(row.Priority ?? 0)?.color;
      return color ? { ink: readableInk(color) } : undefined;
    },
    [lists],
  );

  return (
    <Grid
      label="Procedures"
      rows={shown}
      columns={narrow?.shown ?? columns}
      rowKey={rowKey}
      isSum={isSum}
      rowLook={rowLook}
      {...(narrow && { note: narrow.below, hasChecks: true })}
      selection="many"
      selected={selected}
      onSelect={onSelect}
      onOpen={(row) => !row.isSum && onOpen(row)}
      menu={(chosen) => menu(chosen.filter((row) => !row.isSum))}
      arrangement={arrangement}
      isSortedOutside
      onArrange={setArrangement}
      empty={empty}
    />
  );
}
