// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { chartOf, hasFlag, numberAt, numberText } from "./chart";
import {
  changedReadings,
  clicked,
  directionChosen,
  dragged,
  type Entering,
  isAtEnd,
  numbersBefore,
  opened,
  renewed,
  skipsAsked,
  toFirst,
  toothClicked,
  usualOptions,
  withOptions,
  withSkips,
} from "./entering";
import { mobility, reading } from "./invented";
import { type Act, acted, bindingsOf, spaceBar } from "./keys";
import { type Cell, cellName, cellOf, type Kind, placeName, type Site, toothOf } from "./places";

const at = (kind: Kind, tooth: number, site: Site) => cellOf(kind, tooth, site) as Cell;
const fresh = (skipped: number[] = [], canEdit = true) => opened(chartOf([]), skipped, usualOptions, canEdit);

/** The same keys as in the browser, by their names: "3", "Ctrl+2", "B", "Backspace". */
function press(now: Entering, ...keys: string[]): Entering {
  let next = now;
  const run = (act: Act) => {
    next = acted(next, act);
  };
  for (const key of keys) {
    if (key === " ") run(spaceBar);
    else {
      const binding = bindingsOf(run).find((one) => one.keys === key);
      if (!binding) throw new Error(`No key ${key}`);
      binding.run();
    }
  }
  return next;
}
const numbers = (now: Entering, kind: Kind, tooth: number, ...of: Site[]) =>
  of.map((site) => numberAt(now.chart, at(kind, tooth, site)));
const cursor = (now: Entering) => now.cells.map((cell) => cellName(cell, "universal", "Ging Marg"));

test("an exam opens at the first tooth that isn't skipped", () => {
  expect(cursor(fresh())).toEqual(["Probing, tooth 1, facial, distal"]);
  expect(cursor(fresh([1, 2]))).toEqual(["Probing, tooth 3, facial, distal"]);
  const facials = opened(chartOf([]), [1, 2], { ...usualOptions, sequence: "FacialsFirst" }, true);
  expect(cursor(facials)).toEqual(["Probing, tooth 3, facial, distal"]);
  const upper = Array.from({ length: 16 }, (_, tooth) => tooth + 1);
  expect(cursor(fresh(upper))).toEqual(["Probing, tooth 32, facial, distal"]);
  expect(cursor(fresh(Array.from({ length: 32 }, (_, tooth) => tooth + 1)))).toHaveLength(1);
});

test("numbers go in one after the other, and what changed is told by kind and tooth", () => {
  const now = press(fresh([1]), "3", "2", "4", "5");
  expect(numbers(now, "Probing", 2, "DB", "B", "MB")).toEqual([3, 2, 4]);
  expect(numbers(now, "Probing", 3, "DB", "B")).toEqual([5, null]);
  expect(now.changed).toEqual(["Probing 2", "Probing 3"]);
  expect(placeName(now.cells[0] as Cell, "universal")).toBe("Tooth 3, facial");
});

test("two digits: with Ctrl, or after the button 10, once", () => {
  expect(numbers(press(fresh(), "Ctrl+2", "3"), "Probing", 1, "DB", "B")).toEqual([12, 3]);
  const ten = acted(fresh(), { do: "ten" });
  expect(numbers(press(ten, "1", "1"), "Probing", 1, "DB", "B")).toEqual([11, 1]);
  // A mark in between takes the 10 back.
  expect(numbers(press(acted(press(fresh(), "4"), { do: "ten" }), "B", "1"), "Probing", 1, "DB", "B")).toEqual([4, 1]);
});

test("a margin above the enamel: with Ctrl, or with Ging Marg +", () => {
  const margin = clicked(fresh(), at("GingMargin", 3, "DB"));
  const now = press(margin, "Ctrl+2", "1", "Ctrl+0");
  expect(numbers(now, "GingMargin", 3, "DB", "B", "MB")).toEqual([102, 1, 0]);
  expect([102, 1, 0].map((number) => numberText("GingMargin", number))).toEqual(["+2", "1", "0"]);
  const plus = withOptions(margin, { gingMargPlus: true });
  expect(numbers(press(plus, "3", "0"), "GingMargin", 3, "DB", "B")).toEqual([103, 0]);
  expect(numbers(press(acted(plus, { do: "ten" }), "3"), "GingMargin", 3, "DB")).toEqual([103]);
  // Elsewhere the box changes nothing.
  const probing = withOptions(fresh(), { gingMargPlus: true });
  expect(numbers(press(probing, "3"), "Probing", 1, "DB")).toEqual([3]);
});

test("CAL and attached gingiva follow what is typed, and are never saved", () => {
  let now = press(clicked(fresh(), at("Probing", 3, "DB")), "5");
  expect(numbers(now, "CAL", 3, "DB")).toEqual([null]);
  now = press(clicked(now, at("GingMargin", 3, "DB")), "2");
  now = press(clicked(now, at("MGJ", 3, "DB")), "4");
  expect([...numbers(now, "CAL", 3, "DB"), ...numbers(now, "AttGing", 3, "DB")]).toEqual([7, -1]);
  now = press(clicked(now, at("GingMargin", 3, "DB")), "Ctrl+2");
  expect(numbers(now, "CAL", 3, "DB")).toEqual([3]);
  now = press(clicked(now, at("MGJ", 3, "DB")), "Delete");
  expect(numbers(now, "AttGing", 3, "DB")).toEqual([null]);
  expect(changedReadings(now.chart, now.changed).map((one) => one.SequenceType)).toEqual([
    "Probing",
    "BleedSupPlaqCalc",
    "GingMargin",
    "MGJ",
  ]);
  expect(clicked(now, at("CAL", 3, "DB")).cells).toEqual([]);
});

test("a mark belongs to the number typed last, and the cursor stays", () => {
  const typed = press(fresh(), "3", "4", "B");
  expect(hasFlag(typed.chart, at("Probing", 1, "B"), "bleeding")).toBe(true);
  expect(cursor(typed)).toEqual(["Probing, tooth 1, facial, mesial"]);
  const more = press(typed, "S", "P", "C", " ");
  expect(
    ["bleeding", "suppuration", "plaque", "calculus"].map((flag) =>
      hasFlag(more.chart, at("Probing", 1, "B"), flag as never),
    ),
  ).toEqual([false, true, true, true]);
  // Over the edge of a section too, and the direction stays as it was.
  const edge = press(clicked(fresh(), at("Probing", 16, "DB")), "3", "B");
  expect(hasFlag(edge.chart, at("Probing", 16, "DB"), "bleeding")).toBe(true);
  expect([cursor(edge), edge.direction]).toEqual([["Probing, tooth 16, lingual, distal"], "Right"]);
});

test("with a number under the cursor, with nothing before it, and on a skipped tooth the mark goes where the cursor is", () => {
  const first = press(fresh(), "B");
  expect(hasFlag(first.chart, at("Probing", 1, "DB"), "bleeding")).toBe(true);
  expect(cursor(first)).toEqual(["Probing, tooth 1, facial, distal"]);
  const back = press(fresh(), "3", "ArrowLeft", "P");
  expect(hasFlag(back.chart, at("Probing", 1, "DB"), "plaque")).toBe(true);
  const skipped = press(clicked(press(fresh([2]), "3", "3", "3"), at("Probing", 2, "DB")), "C");
  expect(hasFlag(skipped.chart, at("Probing", 2, "DB"), "calculus")).toBe(true);
  // A row that isn't probing has no marks.
  const margin = press(clicked(fresh(), at("GingMargin", 3, "DB")), "3", "B");
  expect(margin.changed).toEqual(["GingMargin 3"]);
});

test("Triplets: each number three times, each mark goes on, and back by three", () => {
  const triplets = withOptions(fresh(), { triplets: true });
  const now = press(triplets, "3");
  expect(numbers(now, "Probing", 1, "DB", "B", "MB")).toEqual([3, 3, 3]);
  expect(cursor(now)).toEqual(["Probing, tooth 2, facial, distal"]);
  const marked = press(now, "B");
  expect(["DB", "B", "MB"].every((site) => hasFlag(marked.chart, at("Probing", 2, site as Site), "bleeding"))).toBe(
    true,
  );
  expect(numbers(press(now, "Backspace"), "Probing", 1, "DB", "B", "MB")).toEqual([null, null, null]);
  expect(cursor(press(now, "ArrowLeft"))).toEqual(["Probing, tooth 1, facial, distal"]);
});

test("Backspace takes the number before, Delete the one under the cursor; marks stay", () => {
  const now = press(fresh(), "3", "4", "B", "Backspace");
  expect(numbers(now, "Probing", 1, "DB", "B")).toEqual([3, null]);
  expect(hasFlag(now.chart, at("Probing", 1, "B"), "bleeding")).toBe(true);
  expect(cursor(now)).toEqual(["Probing, tooth 1, facial, middle"]);
  expect(numbers(press(fresh(), "3", "ArrowLeft", "Delete"), "Probing", 1, "DB")).toEqual([null]);
});

test("letters go to another row of the same side, where there is one", () => {
  const start = clicked(fresh(), at("Probing", 3, "DB"));
  for (const [key, kind] of [
    ["J", "MGJ"],
    ["G", "GingMargin"],
    ["F", "Furcation"],
    ["M", "Mobility"],
  ] as const)
    expect(press(start, key).cells[0], key).toEqual(at(kind, 3, kind === "Mobility" ? "B" : "DB"));
  expect(press(start, "G", ".").cells).toEqual(start.cells);
  const palate = clicked(fresh(), at("Probing", 3, "DL"));
  expect(press(palate, "J").cells).toEqual(palate.cells);
  expect(press(palate, "M").cells).toEqual(palate.cells);
});

test("dragging takes places of one kind, without skipped teeth, and one key fills them all", () => {
  let now: Entering = { ...fresh([4]), cells: [] };
  for (const cell of [
    at("Probing", 3, "MB"),
    at("Probing", 4, "DB"),
    at("CAL", 5, "B"),
    at("MGJ", 5, "B"),
    at("Probing", 5, "B"),
  ])
    now = dragged(now, cell);
  now = dragged(now, at("Probing", 5, "B"));
  expect(now.cells.map(toothOf)).toEqual([3, 5]);
  const typed = press(now, "4", "B");
  expect([...numbers(typed, "Probing", 3, "MB"), ...numbers(typed, "Probing", 5, "B")]).toEqual([4, 4]);
  expect(hasFlag(typed.chart, at("Probing", 5, "B"), "bleeding")).toBe(true);
  expect(typed.cells).toEqual(now.cells);
  expect(press(now, "ArrowRight").cells).toEqual(now.cells);
});

test("selected teeth: a mark on all their sites, and off when all have it; then SkipTeeth", () => {
  let now = toothClicked(toothClicked(fresh([5]), 3), 5);
  expect([now.cells, now.teeth]).toEqual([[], [3, 5]]);
  expect(press(now, "3")).toBe(now);
  const one = press(clicked(now, at("Probing", 3, "DB")), "B");
  now = press({ ...one, cells: [], teeth: [3, 5] }, "B");
  expect(chartOf(changedReadings(now.chart, ["Probing 3"])).marks[0]?.slice(7, 10)).toEqual([1, 1, 1]);
  expect(now.changed).toEqual(["Probing 3"]);
  const off = press(now, "B");
  expect(hasFlag(off.chart, at("Probing", 3, "ML"), "bleeding")).toBe(false);
  expect(off.teeth).toEqual([3, 5]);
  expect(skipsAsked({ skipped: [5, 1], teeth: [3, 5] })).toEqual([1, 3]);
  expect(withSkips(off, [1, 3]).teeth).toEqual([]);
  expect(toothClicked(toothClicked(off, 3), 5).teeth).toEqual([]);
});

test("Undo goes back number by number, with the cursor, and says what to save again", () => {
  const typed = press(fresh(), "3", "4", "B");
  const saved = { ...typed, changed: [] };
  const one = press(saved, "Ctrl+Z");
  expect(hasFlag(one.chart, at("Probing", 1, "B"), "bleeding")).toBe(false);
  expect(one.changed).toEqual(["Probing 1"]);
  const all = press(one, "Ctrl+Z", "Ctrl+Z", "Ctrl+Z", "Ctrl+Z");
  expect(numbers(all, "Probing", 1, "DB", "B")).toEqual([null, null]);
  expect(cursor(all)).toEqual(cursor(fresh()));
  // Another exam, or one that a colleague changed, has nothing to go back to.
  expect(renewed(typed, chartOf([]), [], true).before).toEqual([]);
});

test("an exam that may only be looked at takes nothing", () => {
  const now = fresh([], false);
  const keys = bindingsOf(() => {}).map((one) => one.keys);
  expect(press(now, ...keys)).toBe(now);
  expect([clicked(now, at("Probing", 3, "B")), toothClicked(now, 3), dragged(now, at("Probing", 3, "B"))]).toEqual([
    now,
    now,
    now,
  ]);
});

test("the buttons Left and Right hold until entry leaves the section", () => {
  const reverse = directionChosen(clicked(fresh(), at("Probing", 1, "B")), "Right");
  expect(cursor(press(reverse, "3"))).toEqual(["Probing, tooth 1, facial, distal"]);
  const crossed = press(directionChosen(clicked(fresh(), at("Probing", 32, "DB")), "Right"), "3");
  expect([cursor(crossed), crossed.chosen]).toEqual([["Probing, tooth 1, lingual, distal"], null]);
  // The arrow keys leave it alone.
  expect(press(reverse, "ArrowRight").direction).toBe("Right");
});

test("a reading is saved whole, with -1 where nothing stands", () => {
  const stored = chartOf([
    reading("Probing", 30, 3, 2, 4, 5),
    mobility(30, 2),
    reading("BleedSupPlaqCalc", 30, 1, 0, 6),
  ]);
  const now = press(clicked(opened(stored, [], usualOptions, true), at("Probing", 30, "L")), "6");
  const [probing, marks] = changedReadings(now.chart, now.changed);
  expect(probing).toEqual(reading("Probing", 30, 3, 2, 4, 5, 6));
  expect(marks).toEqual(reading("BleedSupPlaqCalc", 30, 1, 0, 6, 0, 0, 0));
  const loose = press(clicked(now, at("Mobility", 30, "B")), "Delete");
  expect(changedReadings(loose.chart, ["Mobility 30"])).toEqual([mobility(30, -1)]);
  // A click anywhere on a tooth's mobility is a click on its one place.
  expect(clicked(now, { section: 3, kind: "Mobility", col: 7 }).cells).toEqual([at("Mobility", 30, "B")]);
});

test("the last place says so once it has its number, and the numbers before the cursor are those that were said", () => {
  const last = at("Probing", 32, "DL");
  let now = clicked(fresh(), at("Probing", 32, "ML"));
  expect(numbersBefore(now)).toEqual([]);
  now = press(now, "3", "2");
  expect(now.cells).toEqual([last]);
  expect(isAtEnd(now)).toBe(false);
  expect(numbersBefore(now)).toEqual([3, 2]);
  now = press(now, "4");
  expect(now.cells).toEqual([last]);
  expect(isAtEnd(now)).toBe(true);
  expect(numbersBefore(now)).toEqual([3, 2, 4]);
  now = press(now, "5");
  expect(numbersBefore(now)).toEqual([3, 2, 5]);
  expect(isAtEnd(press(now, "Backspace"))).toBe(false);
  // Anywhere else the cursor goes on, also where a number stands already.
  const inside = press(clicked(fresh(), at("Probing", 3, "B")), "3", "4", "5", "6");
  expect(numbersBefore(inside)).toEqual([4, 5, 6]);
  expect(isAtEnd(clicked(inside, at("Probing", 3, "B")))).toBe(false);
});

test("an exam that was left halfway goes on after its last number, and a full one begins at the first place", () => {
  const begun = press(fresh([1]), "3", "2", "4", "3", "2");
  const again = opened(begun.chart, [1], usualOptions, true);
  expect(again.cells).toEqual([at("Probing", 3, "MB")]);
  expect(numbersBefore(again)).toEqual([4, 3, 2]);
  expect(again.isResumed).toBe(true);
  expect(begun.isResumed).toBeUndefined();
  // And back to where a new one begins: the first tooth that isn't skipped.
  expect(toFirst(again)).toMatchObject({ cells: [at("Probing", 2, "DB")], direction: "Left", chart: begun.chart });
  // Over to the other side: also the direction is the one of there.
  const over = press(clicked(press(fresh(), "3"), at("Probing", 16, "ML")), "5");
  const back = opened(over.chart, [], usualOptions, true);
  expect(back.cells).toEqual(over.cells);
  expect(back.direction).toBe("Right");
  const full = press(clicked(press(fresh(), "3"), at("Probing", 32, "DL")), "5");
  expect(opened(full.chart, [], usualOptions, true).cells).toEqual([at("Probing", 1, "DB")]);
});
