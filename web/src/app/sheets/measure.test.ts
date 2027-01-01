// SPDX-License-Identifier: AGPL-3.0-or-later
// That the page breaks, grows and turns pages as the web server's PDFs do: the cases that both have in common, the places that
// crates/paper/tests/papers.rs works out by hand, and that the numbers of the fonts are those that the sources name.
import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { faces, matches, nearest, otherwise, standIns } from "../font-measures.data";
import { readCases, workedOut } from "./cases";
import { type Font, isKnown, Letters, paperInch } from "./letters";
import { endOf, linesCutOff, type Placed, pagesOf, unknownFonts, widthOf } from "./measure";

/** To a hundredth of an inch; words exactly. */
function expectSame(made: string, expected: string) {
  const parts = (mark: string) => {
    const [numbers = "", ...text] = mark.split(": ");
    return { numbers: numbers.split(" "), text: text.join(": ") };
  };
  const [one, other] = [parts(made), parts(expected)];
  expect(one.text).toBe(other.text);
  expect(one.numbers.length).toBe(other.numbers.length);
  for (const [at, word] of one.numbers.entries()) {
    const number = Number(other.numbers[at]);
    if (Number.isNaN(number)) expect(word).toBe(other.numbers[at]);
    else expect(Math.abs(Number(word) - number), `${made} | ${expected}`).toBeLessThanOrEqual(0.01);
  }
}

test.each(readCases().map((one) => [one.name, one] as const))("as crates/paper: %s", (_, one) => {
  const { pages: made, refused, cut } = workedOut(one);
  expect([refused, cut]).toEqual([one.refused ?? [], one.cut ?? []]);
  expect(made.map(({ length }) => length)).toEqual(one.pages.map(({ length }) => length));
  for (const [page, marks] of made.entries())
    for (const [at, mark] of marks.entries()) expectSame(mark, one.pages[page]?.[at] ?? "");
});

const font = (family: string, size: number, isBold = false): Font => ({ family, size, isBold });
const text = (y: number, height: number, words: string, more: Partial<Placed<number>> = {}): Placed<number> => ({
  key: y,
  x: 25,
  y,
  width: 300,
  height,
  growth: "None",
  content: { kind: "text", text: words, font: font("Microsoft Sans Serif", 12), align: "Left" },
  ...more,
});
const placesOf = (fields: readonly Placed<number>[]) =>
  pagesOf({ width: 346, height: 108, isOnePage: true, fields }).flatMap((page) =>
    page.fields.flatMap(({ pieces }) => pieces.map(({ x, baseline }) => [x, baseline] as const)),
  );

test("a label, as it is worked out by hand in the crate's tests", () => {
  // 12 points are 16.667 units, a sixth of that is 2.778. A line is 2318 / 2048 of the size: 18.864.
  const ascent = (1888 / 2048) * (12 / 72) * 100;
  const label = (address: string) =>
    placesOf([text(10, 19, "Name"), text(29, 19, address, { growth: "DownLocal" }), text(48, 19, "Town")]);
  const two = label("12 Invented Lane\nApt 3");
  for (const [at, y] of [10, 29, 29 + 18.864, 48 + 21].entries()) {
    expect(two[at]?.[0]).toBeCloseTo(25 + 2.778, 2);
    expect(two[at]?.[1]).toBeCloseTo(y + ascent, 2);
  }
  expect(label("12 Invented Lane")[2]?.[1]).toBeCloseTo(48 + 2 + ascent, 2);
});

test("the widths are read as they are packed: some that everybody knows of Arial", () => {
  const arial = Letters.of(font("arial", 72), paperInch);
  const wide = (words: string) => arial.drawn(words, { x: 0, y: 0, width: 0, height: 0 }, "Left")[0]?.width ?? 0;
  expect([wide("A"), wide("i"), wide("0"), wide("W")].map((one) => Math.round(one * 20.48))).toEqual([
    1366, 455, 1139, 1933,
  ]);
  expect(arial.family).toBe("Liberation Sans");
  expect(arial.lacking("A字\n")).toEqual(["字"]);
});

test("a letter counts 3 percent more where a line is broken: measured on Windows, and by a heading that lost its colon there", () => {
  const letters = Letters.of(font("Arial", 10), paperInch);
  const heading = "Reason for today's visit:";
  const drawn = letters.drawn(heading, { x: 0, y: 0, width: 0, height: 0 }, "Left")[0]?.width ?? 0;
  const needed = drawn * 1.03 + letters.size / 3;
  const count = (width: number) => letters.lines(heading, width, null, "word").length;
  expect([count(needed - 0.01), count(needed + 0.01)]).toEqual([2, 1]);
  // In its field of 150 it has no room, and in 2 percent more it has.
  expect([count(150 * 1.04), count(153 * 1.04)]).toEqual([2, 1]);
});

test("a font that nobody has is named, and drawn with the nearest as the web server does it", () => {
  const source = readFileSync("../crates/paper/src/fonts.rs", "utf8");
  const table = /pub const NEAREST:[^=]*=\s*\[([\s\S]*?)\];/.exec(source)?.[1] ?? "";
  expect(nearest).toEqual([...table.matchAll(/\("([^"]+)", "([^"]+)"\)/g)].map(([, named, drawn]) => [named, drawn]));
  expect(source).toContain(`pub const OTHERWISE: &str = "${otherwise}";`);
  const drawn = (family: string, isBold = false) => Letters.of(font(family, 9, isBold), paperInch).family;
  expect(["Nobody Sans", "Tahoma", "georgia", "Consolas"].map((name) => drawn(name, true))).toEqual([
    "Liberation Sans",
    "Liberation Sans",
    "Liberation Serif",
    "Liberation Mono",
  ]);
  // As GDI+ gives them on Windows.
  const tahoma = Letters.of(font("Tahoma", 72), paperInch);
  expect([tahoma.ascent, tahoma.descent, tahoma.pitch].map((one) => Math.round(one * 20.48))).toEqual([
    2049, 423, 2472,
  ]);
  const odd = text(10, 19, "Words", {
    content: { kind: "text", text: "Words", font: font("Nobody Sans", 9), align: "Left" },
  });
  expect(isKnown(font("Nobody Sans", 9))).toBe(false);
  expect(isKnown(font("calibri", 9, true))).toBe(true);
  expect(unknownFonts([odd, text(30, 19, "Words")])).toEqual(["Nobody Sans"]);
  expect(placesOf([odd])).toHaveLength(1);
});

test("how many lines of a text nobody would see", () => {
  const field = (height: number, words: string, more: Partial<Placed<number>> = {}) =>
    linesCutOff(text(0, height, words, more));
  expect(field(19, "one")).toBe(0);
  // The foot takes only the tails of the letters.
  expect(field(16, "one")).toBe(0);
  expect(field(19, "one\ntwo\nthree")).toBe(2);
  expect(field(38, "one\ntwo\n\n")).toBe(0);
  expect(field(19, "one\ntwo", { growth: "DownLocal" })).toBe(0);
  expect(field(8, "one")).toBe(1);
  expect(field(19, "one", { content: { kind: "line" } })).toBe(0);
});

test("a text that may spill goes on below its field, and one that may not ends there", () => {
  const fields = [text(0, 19, "one\ntwo\nthree")];
  const layout = { width: 346, height: 108, isOnePage: true, fields };
  const count = (spills: boolean) => pagesOf(layout, { spills })[0]?.fields[0]?.pieces.length;
  expect([count(false), count(true)]).toEqual([2, 3]);
});

test("how wide a text is, and where a sheet ends", () => {
  // Of 2048 units: A is 1366 wide. 72 points are 100 hundredths of an inch.
  expect(widthOf("AA", font("Arial", 72))).toBeCloseTo((2 * 1366 * 100) / 2048, 3);
  expect(widthOf("", font("Arial", 72))).toBe(0);
  const end = (words: string, more: Partial<Placed<number>> = {}) =>
    endOf({ width: 346, height: 108, isOnePage: true, fields: [text(10, 19, words, more), text(29, 19, "Town")] });
  expect(end("Name")).toBe(48);
  // As by hand above: 38 on the screen, 40 in print, which is 21 more than its place.
  expect(end("Name\nsecond", { growth: "DownGlobal" })).toBe(48 + 21);
  expect(end("one\ntwo\nthree\nfour")).toBeGreaterThan(48 + 19);
});

test("the fonts are those that the crate and the web server name, with their heights", () => {
  const source = readFileSync("../crates/paper/src/fonts.rs", "utf8");
  const table = /pub const MATCHES:[^=]*=\s*\[([\s\S]*?)\];/.exec(source)?.[1] ?? "";
  expect(matches).toEqual([...table.matchAll(/\("([^"]+)", "([^"]+)"\)/g)].map(([, named, drawn]) => [named, drawn]));
  const numbers = /MICROSOFT_SANS_SERIF: Heights = Heights \{(.*?)\}/.exec(source)?.[1] ?? "";
  const heights = [...numbers.matchAll(/([\d.]+) \/ ([\d.]+)/g)].map(([, above, em]) => Number(above) / Number(em));
  expect(standIns.map(({ named, ascent, descent, pitch }) => [named, ascent, descent, pitch])).toEqual([
    ["Microsoft Sans Serif", ...heights],
  ]);
  for (const family of [...matches.map(([, drawn]) => drawn), ...standIns.map(({ drawn }) => drawn)])
    expect(faces.filter((one) => one.family === family).map(({ isBold }) => isBold)).toEqual([false, true]);
});
