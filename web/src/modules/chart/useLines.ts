// SPDX-License-Identifier: AGPL-3.0-or-later
// From the rows of the answer to those that show, each step done again only when something of it has changed.
import { useEffect, useMemo, useState } from "react";
import type { Day } from "../../ui/dates";
import type { Column } from "../../ui/grid/arrange";
import { type Filter, inGroups, linesShown, search } from "./filters";
import type { Lists } from "./lists";
import { type Chart, contextOf, type Line, lineOf, type Row } from "./rows";

/** What stands in the columns that show. The search looks there. */
export const textsShown =
  (columns: readonly Column<Line>[]) =>
  (line: Line): readonly string[] =>
    columns.filter((column) => !column.isExtra).map((column) => column.text(line));

export function useLines(
  { chart, rows, lists, today }: { chart: Chart; rows: readonly Row[]; lists: Lists; today: Day },
  filter: Filter,
  columns: readonly Column<Line>[],
  words: string,
): { all: readonly Line[]; byKey: ReadonlyMap<string, Line>; lines: readonly Line[] } {
  const { audit, notes } = filter.boxes;
  const all = useMemo(() => {
    const context = contextOf(chart, lists, today, audit);
    return rows.map((row) => lineOf(row, context));
  }, [rows, chart, lists, today, audit]);
  const byKey = useMemo(() => new Map(all.map((line) => [line.key, line])), [all]);
  const shown = useMemo(() => inGroups(linesShown(all, filter, chart, lists)), [all, filter, chart, lists]);
  const lines = useMemo(() => search(shown, words, textsShown(columns), notes), [shown, words, columns, notes]);
  return { all, byKey, lines };
}

/** What is typed, a moment after the last key. */
export function useLater(text: string, milliseconds: number): string {
  const [last, setLast] = useState(text);
  useEffect(() => {
    const timer = setTimeout(() => setLast(text), milliseconds);
    return () => clearTimeout(timer);
  }, [text, milliseconds]);
  return last;
}
