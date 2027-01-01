// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import * as tables from "./table";

const markup = '{|\n!Width="100"|Day!!Width="50"|\n|-\n|Monday||9\nto 5\n|-\n|||\n|}';
const read = () => tables.readTable(markup) as tables.Table;

test("a table is read and written as it was", () => {
  expect(read()).toEqual({
    columns: [
      { name: "Day", width: "100" },
      { name: "", width: "50" },
    ],
    rows: [
      ["Monday", "9\nto 5"],
      ["", ""],
    ],
  });
  expect(tables.writeTable(read())).toBe(markup);
  expect(tables.readTable(tables.writeTable(tables.newTable))).toEqual(tables.newTable);
  expect(tables.readTable("{|\n!Day\n|}")).toMatch(/^Table is corrupt. Each header/);
  expect(tables.readTable('{|\n!Width="1"|A\n|-\n|a||b\n|}')).toBe(
    "Table is corrupt. There are 1 columns, but row 1 has 2 cells.",
  );
});

test("what would break a table isn't kept", () => {
  const typed = (row: number, column: number, text: string) =>
    tables.tableFault(tables.typed(read(), { row, column }, text));
  expect(tables.tableFault(read())).toBeNull();
  expect(typed(-1, 1, "<b>")).toBe("The header for column 2 is invalid: this mark has no end: <b>");
  expect(typed(1, 0, "a||b")).toBe("The cell at column 1, row 2 is invalid.");
  expect(typed(0, 1, "<b>x</b> &< 3")).toBeNull();
  expect(tables.tableFault({ ...read(), columns: [{ name: "A", width: "" }] })).toMatch(/^The width of column 1/);
});

test("columns and rows move, come and go", () => {
  const { columns, rows } = tables.swapColumns(read(), 0, 1);
  expect([columns.map(({ name }) => name), rows[0]]).toEqual([
    ["", "Day"],
    ["9\nto 5", "Monday"],
  ]);
  expect(tables.swapRows(read(), 0, 1).rows[1]?.[0]).toBe("Monday");
  expect(tables.addColumn(read(), 0).columns[1]).toEqual({ name: "Header3", width: "100" });
  expect(tables.addRow(read(), 0).rows).toHaveLength(3);
  expect(tables.dropColumn(read(), 0).rows[0]).toEqual(["9\nto 5"]);
  expect(tables.dropRow(read(), 0).rows).toEqual([["", ""]]);
});

test("cells from the clipboard", () => {
  const two = tables.pasted(read(), { row: 1, column: 0 }, "a\tb\r\nc\td\r\n");
  expect(two).toMatchObject({ missing: 0, overwrites: false });
  expect(two.table.rows).toEqual([
    ["Monday", "9\nto 5"],
    ["a", "b"],
    ["c", "d"],
  ]);
  expect(tables.pasted(read(), { row: 0, column: 1 }, "a\tb")).toMatchObject({ missing: 1, overwrites: true });
});

test("nothing leaves half a table behind, a whole one may go", () => {
  const text = `One${markup}two`;
  const end = 3 + markup.length;
  const cuts = (start: number, to = start, type = "insertText") => tables.cutsTable(text, start, to, type);
  expect([cuts(3), cuts(end), cuts(3, end), cuts(0, text.length), cuts(0, 3)]).toEqual([
    false,
    false,
    false,
    false,
    false,
  ]);
  expect([cuts(4), cuts(0, 8), cuts(8, text.length), cuts(end - 1)]).toEqual([true, true, true, true]);
  expect([cuts(end, end, "deleteContentBackward"), cuts(end, end, "deleteContentForward")]).toEqual([true, false]);
  expect([cuts(3, 3, "deleteContentBackward"), cuts(3, 3, "deleteContentForward")]).toEqual([false, true]);
  expect([cuts(end + 2, end + 2, "deleteSoftLineBackward"), cuts(1, 1, "deleteSoftLineForward")]).toEqual([true, true]);
});
