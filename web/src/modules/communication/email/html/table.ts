// SPDX-License-Identifier: AGPL-3.0-or-later
// A table of a formatted e-mail as rows and cells, and back (FormMarkupTableEdit of the Windows app).
import { markFault, rowsOf, tablesIn } from "../../../../app/markup/translate";

export interface Table {
  /** `width` in pixels, as one typed it. */
  columns: readonly { name: string; width: string }[];
  rows: readonly (readonly string[])[];
}
/** Where one is: a row of -1 is the headings. */
export interface Place {
  row: number;
  column: number;
}

const empty = (count: number): string[] => Array.from({ length: count }, () => "");
export const newTable: Table = {
  columns: [1, 2, 3].map((number) => ({ name: `Heading${number}`, width: "100" })),
  rows: [empty(3), empty(3)],
};

/** The words say why it can't be read. Then its markup is for one to put right. */
export function readTable(markup: string): Table | string {
  const [head = "", ...lines] = rowsOf(markup.replace(/\r\n?/g, "\n")).filter((row) => row.trim() !== "|-");
  const cells = head.startsWith("!") ? head.slice(1).split("!!") : [];
  const columns = cells.flatMap((cell) => {
    const [, width, name] = /^Width="(\d+)"\|([\s\S]*)$/.exec(cell) ?? [];
    return width !== undefined && name !== undefined ? [{ name, width }] : [];
  });
  if (columns.length === 0 || columns.length !== cells.length)
    return 'Table is corrupt. Each header must start with Width="#"|.';
  const rows = lines.map((line) => line.slice(1).split("||"));
  const wrong = rows.findIndex((row) => row.length !== columns.length);
  return wrong < 0
    ? { columns, rows }
    : `Table is corrupt. There are ${columns.length} columns, but row ${wrong + 1} has ${rows[wrong]?.length} cells.`;
}

export const writeTable = ({ columns, rows }: Table): string =>
  [
    "{|",
    `!${columns.map(({ name, width }) => `Width="${Number(width)}"|${name}`).join("!!")}`,
    ...rows.flatMap((row) => ["|-", `|${row.join("||")}`]),
    "|}",
  ].join("\n");

/** Signs that would be the table's own. */
const isOwnSign = (cell: string): boolean => /\|\||^\||\|$|\n\|[-}]|\{\|\n/.test(cell);

/** What is wrong in a cell or a heading, which take marks that a text by itself doesn't, as a <br/>. Null: nothing. */
const cellFault = (cell: string): string | null =>
  markFault(`{|\n!Width="100"|\n|-\n|${cell}\n|}`)?.replace(/^Line \d+: /, "") ?? null;

export function tableFault({ columns, rows }: Table): string | null {
  for (const [index, { name, width }] of columns.entries()) {
    const which = `The header for column ${index + 1} is invalid`;
    if (/!!|^!|!$/.test(name) || isOwnSign(name)) return `${which}.`;
    const wrong = cellFault(name);
    if (wrong) return `${which}: ${wrong}`;
    if (!/^0*[1-9]\d{0,3}$/.test(width.trim())) return `The width of column ${index + 1} has to be a number of pixels.`;
  }
  for (const [at, row] of rows.entries())
    for (const [index, cell] of row.entries()) {
      const which = `The cell at column ${index + 1}, row ${at + 1} is invalid`;
      if (isOwnSign(cell)) return `${which}.`;
      const wrong = cellFault(cell);
      if (wrong) return `${which}: ${wrong}`;
    }
  return null;
}

// ---- Changing it -----------------------------------------------------------------------------------------------------------------------

export const typed = (table: Table, { row, column }: Place, text: string): Table =>
  row < 0
    ? { ...table, columns: table.columns.map((one, at) => (at === column ? { ...one, name: text } : one)) }
    : {
        ...table,
        rows: table.rows.map((one, at) => (at === row ? one.map((cell, c) => (c === column ? text : cell)) : one)),
      };

const swapped = <T>(all: readonly T[], one: number, other: number): T[] =>
  all.map((value, at) => (at === one ? (all[other] ?? value) : at === other ? (all[one] ?? value) : value));

export const swapColumns = ({ columns, rows }: Table, one: number, other: number): Table => ({
  columns: swapped(columns, one, other),
  rows: rows.map((row) => swapped(row, one, other)),
});
export const swapRows = (table: Table, one: number, other: number): Table => ({
  ...table,
  rows: swapped(table.rows, one, other),
});

const put = <T>(all: readonly T[], at: number, value: T): T[] => [...all.slice(0, at), value, ...all.slice(at)];
/** To the right of this one. */
export const addColumn = ({ columns, rows }: Table, after: number): Table => ({
  columns: put(columns, after + 1, { name: `Header${columns.length + 1}`, width: "100" }),
  rows: rows.map((row) => put(row, after + 1, "")),
});
export const addRow = (table: Table, after: number): Table => ({
  ...table,
  rows: put(table.rows, after + 1, empty(table.columns.length)),
});

const without = <T>(all: readonly T[], at: number): T[] => all.filter((_, index) => index !== at);
export const dropColumn = ({ columns, rows }: Table, at: number): Table => ({
  columns: without(columns, at),
  rows: rows.map((row) => without(row, at)),
});
export const dropRow = (table: Table, at: number): Table => ({ ...table, rows: without(table.rows, at) });

/** Cells as a program for tables puts them into the clipboard, from this place on. */
export function pasted(table: Table, { row, column }: Place, text: string) {
  const given = text
    .replace(/\r\n?/g, "\n")
    .replace(/\n$/, "")
    .split("\n")
    .map((line) => line.split("\t"));
  const missing = column + Math.max(...given.map((line) => line.length)) - table.columns.length;
  const rows = [...table.rows];
  while (rows.length < row + given.length) rows.push(empty(table.columns.length));
  return {
    /** So many columns more it would need: nothing is put in then. */
    missing: Math.max(missing, 0),
    overwrites: table.rows.some((one, at) => at >= row && one.some((cell, index) => index >= column && cell !== "")),
    table: {
      ...table,
      rows: rows.map((one, at) => {
        const line = given[at - row];
        return line ? one.map((cell, index) => line[index - column] ?? cell) : one;
      }),
    } satisfies Table,
  };
}

/**
 * What one types or takes away here would leave half a table behind. A whole one may go. `inputType` is the browser's word for what one does:
 * Backspace behind a table and Delete before it reach into it as well, and so do those that take a word or a line.
 */
export function cutsTable(text: string, start: number, end: number, inputType = ""): boolean {
  const isReaching = start === end && inputType.startsWith("delete");
  const isBack = isReaching && inputType.endsWith("Backward");
  const isOn = isReaching && inputType.endsWith("Forward");
  const lineStart = text.lastIndexOf("\n", start - 1) + 1;
  const lineEnd = text.indexOf("\n", end);
  const isLine = inputType.includes("Line");
  const from = isBack ? (isLine ? lineStart : start - 1) : start;
  const to = isOn ? (isLine && lineEnd >= 0 ? lineEnd : end + 1) : end;
  return tablesIn(text).some((one) => from < one.to && to > one.from && !(from <= one.from && to >= one.to));
}
