// SPDX-License-Identifier: AGPL-3.0-or-later
// The order in which the chart is gone through. Once, every place, direction and set of skipped teeth was compared with a word-for-word copy of the
// old program's code; these are the cases that say what it does.
import { expect, test } from "vitest";
import { advance, forwardOrReverse, pathDirection, type Sequence, sideways, upOrDown, type Way } from "./advance";
import { allRows, type Cell, cellOf, type Kind, siteOf, sites, toothOf } from "./places";

const way = (sequence: Sequence, skipped: number[] = [], more: Partial<Way> = {}): Way => ({
  sequence,
  direction: "Left",
  chosen: null,
  skipped,
  ...more,
});
/** "3F" is tooth 3, facial. */
const nameOf = (cell: Cell) => `${toothOf(cell)}${cell.section === 0 || cell.section === 3 ? "F" : "L"}`;

/** All places from the first one on until it goes no further. */
function walk(kind: Kind, start: Way, isBack = false, from?: Cell): Cell[] {
  let cell: Cell = from ?? { section: 0, kind, col: kind === "Mobility" ? 2 : 1 };
  const passed = [cell];
  let now = start;
  for (let count = 0; count < 400; count++) {
    const step = advance(cell, now, { isBack });
    if (!step.cell || (step.cell.section === cell.section && step.cell.col === cell.col)) return passed;
    now = { ...now, direction: step.direction };
    cell = step.cell;
    passed.push(cell);
  }
  return passed;
}
/** The sides of teeth in the order of the walk, each once. */
const sides = (cells: readonly Cell[]) => cells.map(nameOf).filter((name, at, all) => name !== all[at - 1]);
const from = (first: number, last: number, side: "F" | "L") =>
  Array.from({ length: Math.abs(last - first) + 1 }, (_, at) => `${first + (last > first ? at : -at)}${side}`);

test("Maxillary First: upper facial, back along the palate, lower facial, back along the tongue", () => {
  const cells = walk("Probing", way("MaxFirst"));
  expect(cells).toHaveLength(192);
  expect(sides(cells)).toEqual([...from(1, 16, "F"), ...from(16, 1, "L"), ...from(32, 17, "F"), ...from(17, 32, "L")]);
});

test("Facials First: both facial sides, then both lingual ones", () => {
  const cells = walk("Probing", way("FacialsFirst"));
  expect(cells).toHaveLength(192);
  expect(sides(cells)).toEqual([...from(1, 16, "F"), ...from(17, 32, "F"), ...from(32, 17, "L"), ...from(16, 1, "L")]);
});

test("within a tooth it goes from the outside in and out again", () => {
  const some = walk("Probing", way("MaxFirst")).slice(0, 6).map(siteOf);
  expect(some).toEqual(["DB", "B", "MB", "DB", "B", "MB"]);
  const tooth9 = walk("Probing", way("MaxFirst")).filter((cell) => nameOf(cell) === "9F");
  expect(tooth9.map(siteOf)).toEqual(["MB", "B", "DB"]);
});

test("skipped teeth are passed in both orders, also the last molars and a whole jaw", () => {
  const molars = [1, 16, 17, 32];
  for (const sequence of ["MaxFirst", "FacialsFirst"] as const) {
    const start = cellOf("Probing", 2, "DB") as Cell;
    const cells = walk("Probing", way(sequence, molars), false, start);
    expect(cells, sequence).toHaveLength(28 * 6);
    expect(cells.some((cell) => molars.includes(toothOf(cell)))).toBe(false);
  }
  const upperOnly = Array.from({ length: 16 }, (_, at) => at + 17);
  expect(sides(walk("Probing", way("MaxFirst", upperOnly)))).toEqual([...from(1, 16, "F"), ...from(16, 1, "L")]);
});

test("a skipped tooth that somebody clicked takes its numbers one after the other", () => {
  const start = cellOf("Probing", 5, "DB") as Cell;
  const step = advance(start, way("MaxFirst", [5, 6]));
  expect(step.cell && siteOf(step.cell)).toBe("B");
});

test("MGJ isn't there at the palate, and mobility once for each tooth", () => {
  expect(sides(walk("MGJ", way("MaxFirst")))).toEqual([
    ...from(1, 16, "F"),
    ...from(32, 17, "F"),
    ...from(17, 32, "L"),
  ]);
  expect(walk("Mobility", way("MaxFirst")).map(nameOf)).toEqual([...from(1, 16, "F"), ...from(32, 17, "F")]);
  expect(walk("Mobility", way("FacialsFirst")).map(nameOf)).toEqual([...from(1, 16, "F"), ...from(17, 32, "F")]);
});

test("Backspace goes the same way back, over the sections", () => {
  const there = walk("Probing", way("MaxFirst", [1, 2]), false, cellOf("Probing", 3, "DB") as Cell);
  const last = there.at(-1) as Cell;
  const back = walk("Probing", way("MaxFirst", [1, 2], { direction: "Right" }), true, last);
  expect(back.map(nameOf)).toEqual(there.toReversed().map(nameOf));
});

test("the direction follows the section, and the word says whether it goes along the path", () => {
  const end = cellOf("Probing", 16, "DB") as Cell;
  const over = advance(end, way("MaxFirst"));
  expect([over.cell && nameOf(over.cell), over.direction]).toEqual(["16L", "Right"]);
  const lower = advance(end, way("FacialsFirst"));
  expect([lower.cell && nameOf(lower.cell), lower.direction]).toEqual(["17F", "Right"]);
  expect(pathDirection("MaxFirst", cellOf("Probing", 20, "B") as Cell)).toBe("Left");
  expect(forwardOrReverse("FacialsFirst", cellOf("Probing", 20, "B") as Cell, "Left")).toBe("Reverse");
});

test("a direction that somebody chose holds in its section, and for both orders", () => {
  const start = cellOf("Probing", 5, "B") as Cell;
  const chosen = { section: 0, direction: "Right" } as const;
  for (const sequence of ["MaxFirst", "FacialsFirst"] as const) {
    const next = advance(start, way(sequence, [], { direction: "Right", chosen })).cell;
    expect(next && siteOf(next), sequence).toBe("DB");
  }
  // In another section Facials First goes by its path again.
  const other = advance(cellOf("Probing", 20, "B") as Cell, way("FacialsFirst", [], { direction: "Left", chosen }));
  expect(other.direction).toBe("Right");
});

test("the arrow keys go where they point, whatever the direction, and never change it", () => {
  for (const sequence of ["MaxFirst", "FacialsFirst"] as const)
    for (const tooth of [5, 28]) {
      for (const site of ["B", "L"] as const) {
        const start = cellOf("Probing", tooth, site) as Cell;
        for (const direction of ["Left", "Right"] as const) {
          expect(sideways(start, way(sequence, [], { direction }), "right")?.col).toBe(start.col + 1);
          expect(sideways(start, way(sequence, [], { direction }), "left")?.col).toBe(start.col - 1);
        }
      }
    }
  expect(advance(cellOf("Probing", 16, "DB") as Cell, way("MaxFirst"), { setsDirection: false }).direction).toBe(
    "Left",
  );
});

test("up and down pass what is worked out, and stop at the middle for mobility", () => {
  let cell: Cell = { section: 0, kind: "Probing", col: 1 };
  const passed = [cell];
  for (let count = 0; count < allRows.length; count++) {
    cell = upOrDown(cell, "down");
    passed.push(cell);
  }
  const rows = [...new Set(passed.map(({ section, kind }) => `${section} ${kind}`))];
  expect(rows).toHaveLength(17);
  expect(rows.join()).not.toMatch(/CAL|AttGing/);
  expect(passed.at(-1)).toEqual({ section: 3, kind: "Probing", col: 2 });
  expect(upOrDown({ section: 0, kind: "GingMargin", col: 7 }, "up").kind).toBe("MGJ");
});

test("every site has one place, and every place its site", () => {
  for (let tooth = 1; tooth <= 32; tooth++)
    for (const site of sites) {
      const cell = cellOf("Probing", tooth, site) as Cell;
      expect([toothOf(cell), siteOf(cell)]).toEqual([tooth, site]);
    }
  expect(cellOf("MGJ", 3, "L")).toBeNull();
  expect(cellOf("MGJ", 30, "L")).not.toBeNull();
});
