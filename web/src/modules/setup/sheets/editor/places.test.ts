// SPDX-License-Identifier: AGPL-3.0-or-later
// Moving, sizing, lining up and copying of fields, as plain sums.
import { expect, test } from "vitest";
import { linesCutOff } from "../../../../app/sheets/measure";
import type { Draft, FieldDef } from "./draft";
import { grownBy } from "./growth";
import { fittingHeight, fittingWidth, growthOf, placedOf } from "./placed";
import {
  alsoInOthers,
  boxOf,
  handlesOf,
  helped,
  inBand,
  inReadingOrder,
  type Lining,
  linedUp,
  moved,
  pasted,
  resized,
  sized,
  withinDesk,
  withMatches,
  without,
} from "./places";

const desk = { width: 850, height: 1100 };
const field = (XPos: number, YPos: number, Width = 100, Height = 20, more: FieldDef = {}): FieldDef => ({
  FieldType: "StaticText",
  XPos,
  YPos,
  Width,
  Height,
  ...more,
});
const draft = (...fields: FieldDef[]): Draft => ({
  def: {},
  items: fields.map((one, at) => ({ key: "abcdefgh"[at] as string, field: one })),
});
const keys = (text: string) => new Set(text);
const at = ({ items }: Draft) => items.map(({ field: { XPos, YPos } }) => [XPos, YPos]);

test("several move together, as far as all of them can, and what nobody knows stays", () => {
  const before = draft(field(10, 10), field(700, 50), field(300, 300, 10, 10, { FieldType: "Odd" as "Line" }));
  expect(at(moved(before, keys("abc"), desk, 5, 7))).toEqual([
    [15, 17],
    [705, 57],
    [300, 300],
  ]);
  // The second one reaches the edge after 50, the first one the top after 10.
  expect(at(moved(before, keys("ab"), desk, 200, -200)).slice(0, 2)).toEqual([
    [60, 0],
    [750, 40],
  ]);
  expect(moved(before, keys("c"), desk, 5, 5)).toBe(before);
  // What stands outside comes back, and goes no further out.
  const outside = boxOf(field(900, -20));
  expect(withinDesk(outside, desk, 30, -5)).toEqual([0, 0]);
  expect(withinDesk(outside, desk, -200, 30)).toEqual([-200, 30]);
});

test("sizing: each side by itself, never smaller than 5, and not out of the paper", () => {
  const one = field(100, 100, 100, 50);
  expect(resized(one, { x: 1, y: 1 }, 20, 10, desk)).toMatchObject({ XPos: 100, YPos: 100, Width: 120, Height: 60 });
  expect(resized(one, { x: -1, y: 0 }, 30, 99, desk)).toMatchObject({ XPos: 130, YPos: 100, Width: 70, Height: 50 });
  expect(resized(one, { x: -1, y: -1 }, 500, 500, desk)).toMatchObject({ XPos: 195, YPos: 145, Width: 5, Height: 5 });
  expect(resized(one, { x: 1, y: 0 }, 5000, 0, desk).Width).toBe(750);
  // A picture keeps its shape at its corners, and not at its sides.
  const picture = { ...one, FieldType: "Image" as const };
  expect(resized(picture, { x: 1, y: 1 }, 100, 0, desk)).toMatchObject({ Width: 200, Height: 100 });
  expect(resized(picture, { x: -1, y: -1 }, -100, 0, desk)).toMatchObject({
    XPos: 0,
    YPos: 50,
    Width: 200,
    Height: 100,
  });
  expect(resized(picture, { x: 1, y: 0 }, 100, 0, desk)).toMatchObject({ Width: 200, Height: 50 });
  // Smaller too, at its corner and by key.
  expect(resized(picture, { x: 1, y: 1 }, -50, 0, desk)).toMatchObject({ Width: 50, Height: 25 });
  expect(sized(draft(picture), keys("a"), -10, 0, desk).items[0]?.field).toMatchObject({ Width: 90, Height: 50 });
  const table = field(0, 0, 10, 10, { FieldType: "Grid" });
  expect(sized(draft(one, table), keys("ab"), 1, 2, desk).items[1]?.field.Width).toBe(10);
});

test("a line has two ends, and can go any way", () => {
  const line = field(100, 100, 200, 0, { FieldType: "Line" });
  expect(handlesOf(line)).toHaveLength(2);
  expect(resized(line, { x: 1, y: 1 }, -250, 10, desk)).toMatchObject({ XPos: 100, Width: -50, Height: 10 });
  expect(resized(line, { x: -1, y: -1 }, 50, 0, desk)).toMatchObject({ XPos: 150, Width: 150, Height: 0 });
  expect(sized(draft(line), keys("a"), 10, 0, desk).items[0]?.field).toMatchObject({ Width: 210, Height: 0 });
  expect(boxOf({ ...line, Width: -50 })).toEqual({ left: 50, top: 100, right: 100, bottom: 100 });
});

test("lining up, and refusing what would lie on each other", () => {
  const before = draft(field(10, 10), field(50, 100, 60), field(200, 300, 40, 40));
  const after = (how: Lining, some = "abc") => {
    const answer = linedUp(before, keys(some), how);
    return "draft" in answer ? at(answer.draft) : answer.why;
  };
  expect(after("left")).toEqual([
    [10, 10],
    [10, 100],
    [10, 300],
  ]);
  expect(after("right")).toEqual([
    [140, 10],
    [180, 100],
    [200, 300],
  ]);
  expect(after("center")).toEqual([
    [75, 10],
    [95, 100],
    [105, 300],
  ]);
  expect(after("top")).toMatch(/lie on each other/);
  expect(after("top", "ac")).toEqual([
    [10, 10],
    [50, 100],
    [200, 10],
  ]);
  expect(after("left", "a")).toMatch(/two fields/);
  // 330 high in all, 80 of it taken: 125 between them.
  expect(after("spaceDown")).toEqual([
    [10, 10],
    [50, 155],
    [200, 300],
  ]);
  const wide = linedUp(before, keys("ab"), "sameWidth");
  expect("draft" in wide && wide.draft.items[1]?.field.Width).toBe(100);
});

test("while one drags: the edge of another field counts before the grid", () => {
  const box = boxOf(field(100, 100));
  const other = boxOf(field(300, 400));
  expect(helped(box, [other], 196, 50, 6, 0)).toEqual({ dx: 200, dy: 50, down: 300, across: null });
  expect(helped(box, [], 13, 27, 6, 10)).toEqual({ dx: 10, dy: 30, down: null, across: null });
  expect(helped(box, [other], 196, 27, 6, 10)).toMatchObject({ dx: 200, dy: 30 });
});

test("a frame drawn with the mouse", () => {
  const { items } = draft(
    field(10, 10),
    field(0, 0, 400, 400, { FieldType: "Rectangle" }),
    field(0, 0, 850, 1100, { FieldType: "Image" }),
    field(20, 60, 100, 0, { FieldType: "Line" }),
  );
  expect(inBand(items, { left: 5, top: 5, right: 50, bottom: 70 })).toEqual(["a", "d"]);
  expect(inBand(items, { left: 390, top: 390, right: 500, bottom: 500 })).toEqual(["b"]);
});

test("the same field in another language goes along, a changed one doesn't", () => {
  const before = draft(
    field(10, 10, 100, 20, { FieldName: "x", Language: "" }),
    field(10, 10, 100, 20, { FieldName: "x", Language: "spa" }),
    field(11, 10, 100, 20, { FieldName: "x", Language: "fra" }),
    field(10, 10, 100, 20, { FieldName: "x", Language: "" }),
  );
  expect([...withMatches(before, keys("a"))]).toEqual(["a", "b"]);
});

test("lined up, the same fields of another language stand where theirs do, and count only once", () => {
  const before = draft(field(10, 10), field(50, 100), field(10, 10, 100, 20, { Language: "spa" }));
  const answer = linedUp(before, keys("ab"), "right");
  expect("draft" in answer && at(alsoInOthers(before, answer.draft, keys("ab")))).toEqual([
    [50, 10],
    [50, 100],
    [50, 10],
  ]);
});

test("copies have no numbers, stay on the paper, and are of the language that shows", () => {
  const before = draft(field(10, 10), field(780, 50, 60));
  const fields = before.items.map(({ field: one }) => ({ ...one, SheetFieldDefNum: 5, SheetDefNum: 1 }));
  const { draft: after, keys: fresh } = pasted(before, fields, "spa", desk, [20, 20]);
  // Together they can go only 10 further right.
  expect(at(after).slice(2)).toEqual([
    [20, 30],
    [790, 70],
  ]);
  expect(fresh.size).toBe(2);
  for (const { key, field: one } of after.items.slice(2)) {
    expect(fresh.has(key)).toBe(true);
    expect(one.Language).toBe("spa");
    expect(one).not.toHaveProperty("SheetFieldDefNum");
  }
  expect(at(without(after, fresh))).toEqual(at(before));
  const order = inReadingOrder(draft(field(50, 20), field(10, 20), field(0, 5)).items);
  expect(order.map(({ key }) => key)).toEqual(["c", "b", "a"]);
});

test("how far a text grows, and what it pushes", () => {
  const words = "one\ntwo\nthree\nfour";
  const text = (YPos: number, FieldValue: string, more: FieldDef = {}) =>
    field(10, YPos, 100, 15, { FieldValue, FontName: "Arial", FontSize: 9, ...more });
  const { def, items } = draft(
    text(10, words, { GrowthBehavior: "DownGlobal" }),
    text(40, "below"),
    text(5, "above"),
    field(300, 60, 100, 0, { FieldType: "Line" }),
  );
  const fields = items.map((item) => placedOf(def, item, growthOf(item.field)));
  // Four lines on the screen are 56 high, and printed 59: so far down goes what is below, also on the web server's paper.
  expect(grownBy(fields, "a", 850, 1100)).toEqual({ height: 59, more: 44, pushed: ["b", "d"], isOff: false });
  expect(grownBy(fields, "a", 850, 90)?.isOff).toBe(true);
  expect(grownBy(fields, "b", 850, 1100)).toBeNull();
  expect(grownBy(fields, "d", 850, 1100)).toBeNull();
});

test("a place that is made to fit its words: the least height, or the least width, that shows them all", () => {
  const words =
    "Made-up words of a consent, which take more than one line in a field of this width, and even more in a narrow one.";
  const text: FieldDef = {
    FieldType: "StaticText",
    FieldValue: words,
    FontName: "Arial",
    FontSize: 9,
    Width: 200,
    Height: 15,
  };
  const def = { SheetType: "Consent", FontName: "Arial", FontSize: 9, Width: 850, Height: 1100 } as const;
  const cut = (more: Partial<FieldDef>) => linesCutOff(placedOf(def, { key: "", field: { ...text, ...more } }));
  const Height = fittingHeight(def, text, 1100);
  expect([cut({}) > 0, cut({ Height }), cut({ Height: Height - 1 }) > 0]).toEqual([true, 0, true]);
  const Width = fittingWidth(def, text, 800);
  expect([cut({ Width }), cut({ Width: Width - 1 }) > 0]).toEqual([0, true]);
  // With room for three lines it gets narrower, and it never gets wider than the page.
  expect(fittingWidth(def, { ...text, Height: 45 }, 800)).toBeLessThan(Width / 2);
  expect(fittingWidth(def, { ...text, FieldValue: words.repeat(9) }, 300)).toBe(300);
  // One that is much too large gets smaller.
  expect(fittingWidth(def, { ...text, FieldValue: "Yes", Width: 500 }, 800)).toBeLessThan(40);
});
