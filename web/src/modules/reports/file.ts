// SPDX-License-Identifier: AGPL-3.0-or-later
// A report as a file: what the grid shows, all rows, with the sums.
import type { Column } from "../../ui/grid/arrange";
import type { Line } from "./table";

export interface Sheet {
  title: string;
  columns: readonly Column<Line>[];
  lines: readonly Line[];
}

/** One line, as the Windows app writes it. */
const flat = (text: string): string => text.replace(/\r\n|[\r\n\t\u00a0]/g, " ");
const isNumber = (text: string): boolean => /^-?[\d,]*\.?\d+%?$/.test(text);
/** A spreadsheet takes what begins with one of these for a formula, and runs it. */
const safe = (text: string): string => (/^[=+\-@']/.test(text) && !isNumber(text) ? `'${text}` : text);

const rowsOf = ({ columns, lines }: Sheet): string[][] => [
  columns.map(({ head }) => head),
  ...lines.map((line) => columns.map(({ text }) => text(line))),
  ...(columns.some(({ total }) => total !== undefined) ? [columns.map(({ total = "" }) => total)] : []),
];

const quoted = (text: string): string => `"${text.replaceAll('"', '""')}"`;
/** For a spreadsheet numbers stand without commas between the thousands. */
const inSheet = (text: string): string => (isNumber(text) ? text.replaceAll(",", "") : quoted(safe(flat(text))));

const join = (sheets: readonly Sheet[], row: (cells: string[]) => string): string =>
  sheets
    .map((sheet) =>
      [...(sheets.length > 1 ? [sheet.title] : []), ...rowsOf(sheet).map(row)].map((line) => `${line}\r\n`).join(""),
    )
    .join("\r\n");

export const asCsv = (sheets: readonly Sheet[]): string => join(sheets, (cells) => cells.map(inSheet).join(","));
/** As the button Export of the old window wrote it. */
export const asText = (sheets: readonly Sheet[]): string =>
  join(sheets, (cells) => cells.map((cell) => safe(flat(cell))).join("\t"));

/** Gives the browser a file to keep. The mark at its beginning tells a spreadsheet that it is UTF-8. */
export function keep(name: string, text: string, type: string): void {
  const address = URL.createObjectURL(new Blob(["\uFEFF", text], { type: `${type};charset=utf-8` }));
  const link = document.createElement("a");
  link.href = address;
  link.download = name.replace(/[\\/:*?"<>|]/g, "-");
  link.click();
  setTimeout(() => URL.revokeObjectURL(address), 60_000);
}
