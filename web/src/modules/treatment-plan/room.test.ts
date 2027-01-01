// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import type { Column } from "../../ui/grid/arrange";
import { columnsAway } from "./room";

const column = (id: string, width: number): Column<null> => ({ id, head: id, width, text: () => "" });
// Up to Pat 50 + 40 + 150 + 60 = 300. What stands behind it doesn't matter.
const columns = [
  column("Done", 50),
  column("Sub", 40),
  column("Description", 150),
  column("Pat", 60),
  column("Dx", 90),
];

test("Done and Sub go when Pat has no room, and not a pixel before", () => {
  expect(columnsAway(columns, {}, 300)).toEqual([]);
  expect(columnsAway(columns, {}, 299)).toEqual(["Done", "Sub"]);
  // Also when that isn't enough.
  expect(columnsAway(columns, {}, 100)).toEqual(["Done", "Sub"]);
});

test("widths and order that somebody chose count", () => {
  expect(columnsAway(columns, { widths: { Description: 151 } }, 300)).toEqual(["Done", "Sub"]);
  expect(columnsAway(columns, { widths: { Description: 100 } }, 250)).toEqual([]);
  // Sub stands behind Pat: it takes no room from it.
  expect(columnsAway(columns, { order: ["Done", "Description", "Pat", "Sub", "Dx"] }, 259)).toEqual(["Done"]);
  expect(columnsAway(columns, { order: ["Pat", "Done", "Sub", "Description", "Dx"] }, 60)).toEqual([]);
});

test("a column that somebody has shown or hidden themselves stays as it is", () => {
  expect(columnsAway(columns, { shown: { Done: true } }, 200)).toEqual(["Sub"]);
  // Without Done 250 are enough.
  expect(columnsAway(columns, { shown: { Done: false } }, 250)).toEqual([]);
  expect(columnsAway(columns, { shown: { Done: false } }, 249)).toEqual(["Sub"]);
});

test("without Pat there is nothing to make room for", () => {
  expect(columnsAway(columns, { shown: { Pat: false } }, 10)).toEqual([]);
  expect(columnsAway(columns.slice(0, 3), {}, 10)).toEqual([]);
});
