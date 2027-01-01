// SPDX-License-Identifier: AGPL-3.0-or-later
// Order, width and sorting of the columns. What a person changed is one small value, which the app can keep for that person.
import type { ReactNode } from "react";

export interface Look {
  /** #rrggbb. Chosen by the program or by the practice. */
  ground?: string | undefined;
  /** #rrggbb. Without it, black or white, whichever can be read on the ground. */
  ink?: string | undefined;
  isBold?: boolean | undefined;
}

export interface Column<Row> {
  /** Its name in what is kept for a person. It never changes. */
  id: string;
  head: string;
  /** In pixels at the usual text size. For a column that grows, the least. */
  width: number;
  /** Takes a share of the room that is left, by this weight. If none does, the last column takes it all. */
  grow?: number;
  align?: "left" | "center" | "right";
  /** What stands in the cell: it is shown, copied, measured, and found by typing. */
  text: (row: Row) => string;
  /** When more than text is to be shown: a picture, a link. */
  show?: (row: Row) => ReactNode;
  /** What the column is sorted by: a date as the API writes it, cents, minutes. Without it, the text. */
  sortBy?: (row: Row) => string | number | null;
  look?: (row: Row) => Look | undefined;
  /** What has no room in the cell. It shows when the mouse rests there, on a tap, and from the menu of the row. */
  hint?: (row: Row) => string | undefined;
  /** Long text goes on in the next line, and the row grows. */
  isWrapped?: boolean;
  /** It stands still at the left while the others are scrolled sideways. Only the first column can. */
  isFixed?: boolean;
  /** Is there, but shows only when somebody asks for it. */
  isExtra?: boolean;
  /** What stands below the column. Sums come from the API. */
  total?: string;
}

export interface Sorting {
  column: string;
  isDown: boolean;
}

export interface Arrangement {
  sorting?: Sorting | null;
  /** By id, in pixels at the usual text size. */
  widths?: Readonly<Record<string, number>>;
  /** Ids from left to right. Columns it doesn't name keep their place behind their neighbor. */
  order?: readonly string[];
  /** By id: shown or hidden against what the list says. */
  shown?: Readonly<Record<string, boolean>>;
  /** Small rows or large ones, against what the list begins with. */
  isCompact?: boolean;
}

export const narrowest = 20;

/** All columns in the person's order, hidden ones too. */
export function inOrder<Row>(columns: readonly Column<Row>[], { order }: Arrangement): readonly Column<Row>[] {
  if (!order) return columns;
  const result = order.map((id) => columns.find((column) => column.id === id)).filter((column) => column !== undefined);
  columns.forEach((column, index) => {
    if (result.includes(column)) return;
    // New since the person arranged the list: after the column that stands before it in the list.
    const before = columns.slice(0, index).findLast((one) => result.includes(one));
    result.splice(before ? result.indexOf(before) + 1 : 0, 0, column);
  });
  return result;
}

export function isShown<Row>(column: Column<Row>, { shown }: Arrangement): boolean {
  return shown?.[column.id] ?? !column.isExtra;
}

/** Puts a column before another one, or at the end. */
export function moved<Row>(ordered: readonly Column<Row>[], id: string, before: string | null): readonly string[] {
  const ids = ordered.map((column) => column.id).filter((one) => one !== id);
  const at = before === null ? -1 : ids.indexOf(before);
  ids.splice(at < 0 ? ids.length : at, 0, id);
  return ids;
}

/** The size of the letters for which widths are given; they grow with the letters. Figtree is a little wider than the letters of old. */
export const usualLetters = 12;
const em = (pixels: number) => `${Number((pixels / usualLetters).toFixed(3))}em`;

/**
 * The widths for the browser. A column somebody made wider or narrower keeps its width; those that grow share the rest, and when all
 * together are wider than the list, it scrolls sideways.
 */
export function layOut<Row>(
  visible: readonly Column<Row>[],
  { widths }: Arrangement,
  before = 0,
): { columns: string; least: string } {
  const isGrowing = visible.some((column) => column.grow);
  let least = before;
  const columns = visible.map((column, index) => {
    const own = widths?.[column.id];
    const width = Math.max(narrowest, own ?? column.width);
    least += width;
    const grow = isGrowing ? column.grow : index === visible.length - 1 ? 1 : undefined;
    return own === undefined && grow ? `minmax(${em(width)}, ${grow}fr)` : em(width);
  });
  if (before) columns.unshift(em(before));
  return { columns: columns.join(" "), least: em(least) };
}

const collator = new Intl.Collator("en-US");

function compare(one: string | number | null, other: string | number | null): number {
  // Nothing comes first, as in the Windows app.
  if (one === null || other === null) return one === other ? 0 : one === null ? -1 : 1;
  if (typeof one === "number" && typeof other === "number") return one - other;
  return collator.compare(String(one), String(other));
}

/**
 * Rows that are equal stay in the order in which they came, upwards and downwards. A subtotal stays where it is, and the rows above it are
 * sorted among themselves.
 */
export function sorted<Row>(
  rows: readonly Row[],
  columns: readonly Column<Row>[],
  sorting: Sorting | null | undefined,
  isSum?: (row: Row) => boolean,
): readonly Row[] {
  const column = columns.find((one) => one.id === sorting?.column);
  if (!sorting || !column) return rows;
  const by = column.sortBy ?? column.text;
  const way = sorting.isDown ? -1 : 1;
  const inTurn = (group: readonly Row[]) =>
    group
      .map((row) => ({ row, by: by(row) }))
      .sort((one, other) => way * compare(one.by, other.by))
      .map(({ row }) => row);
  if (!isSum) return inTurn(rows);
  const result: Row[] = [];
  let group: Row[] = [];
  for (const row of rows) {
    if (!isSum(row)) group.push(row);
    else {
      result.push(...inTurn(group), row);
      group = [];
    }
  }
  return [...result, ...inTurn(group)];
}

/** The list as somebody has it before them: their columns in their order, and all rows as they are sorted, also those out of view. In words only. */
export interface Shown {
  heads: readonly { id: string; head: string; isRight: boolean }[];
  /** `heading`: of a group, over the whole width. `note`: below the row. */
  rows: readonly {
    key: string | number;
    cells: readonly string[];
    heading?: string | undefined;
    note?: string | undefined;
    isSum: boolean;
  }[];
}

/** As a table for other programs: a tab between cells, a line for each row. */
export function asTable<Row>(rows: readonly Row[], columns: readonly Column<Row>[]): string {
  return rows
    .map((row) =>
      columns.map((column) => column.text(row).replaceAll("\t", "    ").replaceAll(/\r?\n/g, " ")).join("\t"),
    )
    .join("\r\n");
}
