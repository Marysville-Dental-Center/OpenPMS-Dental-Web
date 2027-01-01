// SPDX-License-Identifier: AGPL-3.0-or-later
// A column is as wide as what stands in it: half an amount is a wrong amount. What a person has dragged keeps its width.
import type { Column } from "../../ui/grid/arrange";

/** How wide the letters are, at the size for which the widths of columns are given. A little more than they need. */
function lengthOf(text: string): number {
  let length = 0;
  for (const letter of text) {
    if (/[.,:;' ]/.test(letter)) length += 3.3;
    else if (letter === "-") length += 5;
    else length += /[a-z]/.test(letter) ? 6.6 : /\d/.test(letter) ? 7.3 : 8.2;
  }
  return length;
}
const edges = 10;
/** So that one odd row doesn't take the room of all others. */
const most = 110;

/** Columns whose words go on in the next line, or that take the room that is left, stay as they are. */
export function fitted<Row>(columns: readonly Column<Row>[], rows: readonly Row[]): readonly Column<Row>[] {
  return columns.map((column) => {
    if (column.isWrapped || column.grow) return column;
    const needed = rows.reduce((longest, row) => Math.max(longest, lengthOf(column.text(row))), 0);
    return { ...column, width: Math.max(column.width, Math.min(most, Math.ceil(needed + edges))) };
  });
}
