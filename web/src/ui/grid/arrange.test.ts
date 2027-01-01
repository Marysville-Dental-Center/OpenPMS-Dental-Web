// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { asTable, type Column, inOrder, layOut, moved, sorted } from "./arrange";

interface Row {
  name: string;
  count: number | null;
}
const columns: readonly Column<Row>[] = [
  { id: "name", head: "Name", width: 100, text: (row) => row.name },
  { id: "count", head: "Count", width: 40, text: (row) => String(row.count ?? ""), sortBy: (row) => row.count },
];
const rows: readonly Row[] = [
  { name: "b", count: 10 },
  { name: "A", count: 9 },
  { name: "c", count: null },
  { name: "a", count: 9 },
];
const names = (list: readonly Row[]) => list.map((row) => row.name).join("");

test("numbers are sorted as numbers, nothing comes first, and equal rows keep their order both ways", () => {
  expect(names(sorted(rows, columns, { column: "count", isDown: false }))).toBe("cAab");
  expect(names(sorted(rows, columns, { column: "count", isDown: true }))).toBe("bAac");
  expect(names(sorted(rows, columns, { column: "name", isDown: false }))).toBe("aAbc");
  expect(sorted(rows, columns, null)).toBe(rows);
  expect(sorted(rows, columns, { column: "gone", isDown: false })).toBe(rows);
});

test("a column that is new since somebody arranged the list appears beside its neighbor", () => {
  const more: readonly Column<Row>[] = [{ id: "a", head: "", width: 1, text: () => "" }, ...columns];
  const ids = inOrder(more, { order: ["count", "gone", "name"] }).map((column) => column.id);
  expect(ids).toEqual(["a", "count", "name"]);
  expect(
    inOrder([...columns, { id: "z", head: "", width: 1, text: () => "" }], { order: ["count", "name"] }).map(
      (one) => one.id,
    ),
  ).toEqual(["count", "z", "name"]);
});

test("a column is moved before another one, or to the end", () => {
  expect(moved(columns, "count", "name")).toEqual(["count", "name"]);
  expect(moved(columns, "name", null)).toEqual(["count", "name"]);
});

test("a column somebody sized keeps its width; the last one takes the rest if none grows", () => {
  expect(layOut(columns, {})).toEqual({ columns: "7.692em minmax(3.077em, 1fr)", least: "10.769em" });
  expect(layOut(columns, { widths: { count: 5 } })).toEqual({ columns: "7.692em 1.538em", least: "9.231em" });
  expect(layOut([{ ...(columns[0] as Column<Row>), grow: 2 }, columns[1] as Column<Row>], {}).columns).toBe(
    "minmax(7.692em, 2fr) 3.077em",
  );
});

test("copied rows are a table: no tab or line within a cell breaks it", () => {
  expect(
    asTable(
      [
        { name: "one\ttwo\nthree", count: 1 },
        { name: "x", count: null },
      ],
      columns,
    ),
  ).toBe("one    two three\t1\r\nx\t");
});
