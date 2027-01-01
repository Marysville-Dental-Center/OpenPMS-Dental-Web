// SPDX-License-Identifier: AGPL-3.0-or-later
// The list of the progress notes: its rows in the practice's colors, and what can be done with them.
import { type ReactNode, useCallback, useEffect, useMemo, useRef } from "react";
import { readableInk, token } from "../../ui/colors";
import type { Column } from "../../ui/grid/arrange";
import { Grid, type GridHandle } from "../../ui/grid/Grid";
import type { Key } from "../../ui/grid/select";
import type { MenuEntries } from "../../ui/Menu";
import type { ReadyMark } from "./beforeAfter";
import styles from "./Chart.module.css";
import { withProcedures } from "./marking";
import { black, type Line } from "./rows";
import { emptyText } from "./showing";

const rowKey = (line: Line) => line.key;

/** A procedure is written in the color of its status. Anything else has its color at the edge. */
const lookOf = ({ row, ink = black }: Line) => {
  if (!row.Procedure) return { strip: ink === black ? token("--dot-quiet") : ink };
  return ink === black ? undefined : { ink: readableInk(ink) };
};

/** Room for the arrow that opens a group note. */
const withRoom = ([first, ...rest]: readonly Column<Line>[]): readonly Column<Line>[] =>
  first ? [{ ...first, width: first.width + 34 }, ...rest] : [];

/** In the description, and beside its words, which are copied and found as before. */
const withMark = (columns: readonly Column<Line>[], ready: ReadyMark): readonly Column<Line>[] =>
  columns.map((column) =>
    column.id === "Description"
      ? {
          ...column,
          show: (line) => {
            const mark = ready(line);
            if (!mark) return column.text(line);
            return (
              <>
                {column.text(line)}{" "}
                <button
                  type="button"
                  className={styles.readyMark}
                  // The press is for this button, and marks no row.
                  onPointerDown={(event) => event.stopPropagation()}
                  onDoubleClick={(event) => event.stopPropagation()}
                  onClick={(event) => {
                    event.stopPropagation();
                    mark.onSelect();
                  }}
                >
                  {mark.text}
                </button>
              </>
            );
          },
        }
      : column,
  );

export function Notes({
  lines,
  columns,
  width,
  showsNotes,
  typed,
  isAudit,
  marked,
  onMark,
  onOpen,
  menu,
  actions,
  details,
  ready,
  name,
  isSearched,
  hasNothing,
}: {
  lines: readonly Line[];
  columns: readonly Column<Line>[];
  /** Of the list, as the columns were made for it. */
  width: number;
  showsNotes: boolean;
  /** The group notes that are open in their rows: what they say stands in the field. */
  typed: ReadonlySet<number>;
  isAudit: boolean;
  marked: ReadonlySet<Key>;
  onMark: (marked: ReadonlySet<Key>) => void;
  onOpen: (line: Line) => void;
  menu: (lines: readonly Line[]) => MenuEntries;
  actions: (lines: readonly Line[]) => ReactNode;
  /** What opens below a row: the field of a group note. */
  details: (line: Line) => (() => ReactNode) | undefined;
  /** What stands behind the words of a row that has a before and after. */
  ready?: ReadyMark | undefined;
  /** Another one is another list, which begins at its end again. */
  name: string;
  isSearched: boolean;
  /** There is no entry at all, whatever the boxes say. */
  hasNothing: boolean;
}) {
  const byKey = useMemo(() => new Map(lines.map((line) => [line.key, line])), [lines]);
  const noteOf = useCallback(
    ({ row, note }: Line) => (typed.has(row.ObjectNum) ? undefined : note || undefined),
    [typed],
  );
  const wider = useMemo(() => withRoom(ready ? withMark(columns, ready) : columns), [columns, ready]);
  const list = useRef<GridHandle>(null);
  const shownName = useRef(name);
  useEffect(() => {
    if (shownName.current === name) return;
    shownName.current = name;
    list.current?.toEnd();
  }, [name]);
  // A panel that opens for a row makes the list narrower and its rows higher: that row stays in sight.
  const [first] = marked;
  const markedRow = useRef(first);
  markedRow.current = first;
  const shownWidth = useRef(width);
  useEffect(() => {
    if (shownWidth.current === width) return;
    const isKnown = shownWidth.current > 0;
    shownWidth.current = width;
    if (isKnown && markedRow.current !== undefined) list.current?.scrollTo(markedRow.current);
  }, [width]);
  return (
    <Grid
      handle={list}
      label="Progress Notes"
      rows={lines}
      columns={wider}
      rowKey={rowKey}
      rowLook={lookOf}
      {...(showsNotes && { note: noteOf })}
      selection="many"
      selected={marked}
      onSelect={(next) => onMark(withProcedures(next, byKey, isAudit))}
      onOpen={onOpen}
      menu={menu}
      actions={actions}
      details={details}
      keepsOrder
      startsAtEnd
      startsCompact
      empty={emptyText(hasNothing, isSearched)}
    />
  );
}
