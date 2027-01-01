// SPDX-License-Identifier: AGPL-3.0-or-later
// A list or a report as a file: what the grid shows, all rows, with the sums.
import type { Column } from "../ui/grid/arrange";

export interface Sheet<Row> {
  /** Stands above it where there are several. */
  title: string;
  /** Those that show, in their order (`inOrder`, `isShown` in arrange.ts). */
  columns: readonly Column<Row>[];
  lines: readonly Row[];
}

/** One line, as the Windows app writes it. */
const flat = (text: string): string => text.replace(/\r\n|[\r\n\t\u00a0]/g, " ");
const isNumber = (text: string): boolean => /^-?[\d,]*\.?\d+%?$/.test(text);
/** A spreadsheet takes what begins with one of these for a formula, and runs it. */
const safe = (text: string): string => (/^[=+\-@']/.test(text) && !isNumber(text) ? `'${text}` : text);

const rowsOf = <Row>({ columns, lines }: Sheet<Row>): string[][] => [
  columns.map(({ head }) => head),
  ...lines.map((line) => columns.map(({ text }) => text(line))),
  ...(columns.some(({ total }) => total !== undefined) ? [columns.map(({ total = "" }) => total)] : []),
];

const quoted = (text: string): string => `"${text.replaceAll('"', '""')}"`;
/** For a spreadsheet numbers stand without commas between the thousands. */
const inSheet = (text: string): string => (isNumber(text) ? text.replaceAll(",", "") : quoted(safe(flat(text))));

const join = <Row>(sheets: readonly Sheet<Row>[], row: (cells: string[]) => string): string =>
  sheets
    .map((sheet) =>
      [...(sheets.length > 1 ? [sheet.title] : []), ...rowsOf(sheet).map(row)].map((line) => `${line}\r\n`).join(""),
    )
    .join("\r\n");

export const asCsv = <Row>(sheets: readonly Sheet<Row>[]): string =>
  join(sheets, (cells) => cells.map(inSheet).join(","));
/** As the button Export of the old window wrote it. */
export const asText = <Row>(sheets: readonly Sheet<Row>[]): string =>
  join(sheets, (cells) => cells.map((cell) => safe(flat(cell))).join("\t"));

/**
 * Gives the browser a file to keep. The mark at its beginning tells a spreadsheet that it is UTF-8. `isBare`: without it, for a file that
 * another program reads by its places.
 */
export function keep(name: string, text: string, type: string, { isBare = false } = {}): void {
  const address = URL.createObjectURL(new Blob(isBare ? [text] : ["\uFEFF", text], { type: `${type};charset=utf-8` }));
  const link = document.createElement("a");
  link.href = address;
  link.download = name.replace(/[\\/:*?"<>|]/g, "-");
  link.click();
  setTimeout(() => URL.revokeObjectURL(address), 60_000);
}
