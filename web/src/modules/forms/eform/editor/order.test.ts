// SPDX-License-Identifier: AGPL-3.0-or-later
// Where fields go, in rows and on pages. A form is written as "ab c / d": a and b beside each other, c below, d on the next page. Capital letters
// are lists, which have a row of their own.
import { expect, test } from "vitest";
import { hiddenIn, pagesOf } from "../rules";
import type { Item } from "./draft";
import { fieldOf } from "./layout";
import { dropped, listOf, movedBy, type Side, sheetsOf, type Way, without, withPasted } from "./order";

function form(text: string): readonly Item[] {
  let breaks = 0;
  return text.split(" ").flatMap((row) =>
    [...row].map((letter, at): Item => {
      if (letter === "/") breaks += 1;
      const FieldType = letter === "/" ? "PageBreak" : /[A-Z]/.test(letter) ? "MedicationList" : "TextField";
      return {
        key: letter === "/" ? `/${breaks}` : letter,
        field: { FieldType, ValueLabel: letter, IsHorizStacking: at > 0, Translations: [] },
      };
    }),
  );
}
const said = (items: readonly Item[]): string =>
  sheetsOf(items)
    .map(({ rows }) => rows.map((row) => row.map(({ key }) => key).join("")).join(" "))
    .join(" / ");
const keys = (letters: string) => new Set(letters);
const by = (text: string, chosen: string, way: Way) => {
  const answer = movedBy(form(text), keys(chosen), way);
  return "why" in answer ? answer.why : said(answer.items);
};

test("rows are the same as on the page for filling", () => {
  const items = form("ab c / d ef G h");
  const fields = items.map((item) => fieldOf(item));
  const pages = pagesOf(fields, hiddenIn(fields, new Map(), { isMinor: true, day: "2027-01-12" }));
  const drawn = pages.map(({ rows }) => rows.map((row) => row.map(({ key }) => key).join("")).join(" ")).join(" / ");
  expect(said(items)).toBe(drawn);
  expect(listOf(sheetsOf(items))).toEqual(items);
});

test("up and down go by rows and over the pages", () => {
  expect(by("a b c", "c", "up")).toBe("a c b");
  expect(by("a b c", "a", "down")).toBe("b a c");
  // Out of a row that stays.
  expect(by("a bcd e", "c", "up")).toBe("a c bd e");
  expect(by("a bcd e", "b", "down")).toBe("a cd b e");
  // A whole row stays one.
  expect(by("a bc d", "bc", "up")).toBe("bc a d");
  expect(by("a b / c", "c", "up")).toBe("a b c / ");
  expect(by("a b / c", "b", "down")).toBe("a / b c");
  expect(by("a b", "a", "up")).toBe("It stands at the top already.");
  expect(by("a b", "b", "down")).toBe("It stands at the end already.");
  expect(by("a b", "", "up")).toMatch(/^Choose a field first/);
});

test("beside the one above and away from it", () => {
  expect(by("a b c", "b", "beside")).toBe("ab c");
  expect(by("ab c d", "cd", "beside")).toBe("abcd");
  expect(by("abc", "b", "apart")).toBe("ac b");
  expect(by("a b", "b", "apart")).toBe("It has a row of its own already.");
  expect(by("A b", "b", "beside")).toMatch(/row of their own/);
  expect(by("a b", "a", "beside")).toBe("Nothing stands above it on this page.");
  expect(by("a / b", "b", "beside")).toBe("Nothing stands above it on this page.");
  expect(by("ab", "b", "beside")).toBe("It stands beside another one already.");
});

test("to another page", () => {
  expect(by("a b / c d", "a", "pageDown")).toBe("b / a c d");
  expect(by("a b / c d", "d", "pageUp")).toBe("a b d / c");
  expect(by("a / b", "b", "pageDown")).toBe("It is on the last page already.");
  expect(by("a / b", "a", "pageUp")).toBe("It is on the first page already.");
});

test("dropped above, below or beside a field", () => {
  const drop = (text: string, chosen: string, at: string, side: Side) => {
    const items = dropped(form(text), keys(chosen), at, side);
    return items && said(items);
  };
  expect(drop("a b c", "c", "a", "above")).toBe("c a b");
  expect(drop("ab c", "c", "b", "below")).toBe("ab c");
  expect(drop("ab c", "c", "b", "left")).toBe("acb");
  expect(drop("ab c", "a", "c", "right")).toBe("b ca");
  expect(drop("a / b c", "a", "/1", "above")).toBe(" / a b c");
  expect(drop("a B", "a", "B", "left")).toBeNull();
  expect(drop("a b", "a", "a", "below")).toBeNull();
});

test("without some: a row goes on, and two pages become one without their break", () => {
  const take = (text: string, chosen: readonly string[]) => said(without(form(text), new Set(chosen)));
  // c mustn't slip up into the row of a.
  expect(take("a bc d", ["b"])).toBe("a c d");
  expect(take("a / b c", ["/1"])).toBe("a b c");
  expect(take("a b / bc", ["a"])).toBe("b / bc");
});

test("pasted behind what is chosen, in the rows that they had, also with a page break among them", () => {
  const renamed = (text: string) => form(text).map((one) => ({ ...one, key: one.key.replace("/", "+") }));
  const paste = (text: string, behind: string, what: string) =>
    said(withPasted(form(text), keys(behind), renamed(what)));
  expect(paste("a b", "a", "xy z")).toBe("a xy z b");
  expect(paste("ab c", "a", "x")).toBe("ab x c");
  expect(paste("a / b", "", "x")).toBe("a / b x");
  expect(paste("a b", "a", "x / y")).toBe("a x / y b");
});

test("a mark is touched only where a row would be another one", () => {
  // The first of a form that says to stand beside one before it: that has no effect, and stays as it is.
  const items = form("a b c").map((one) =>
    one.key === "a" ? { ...one, field: { ...one.field, IsHorizStacking: true } } : one,
  );
  const answer = movedBy(items, keys("c"), "up");
  expect("items" in answer && answer.items[0]).toBe(items[0]);
  expect("items" in answer && answer.items.every((one) => items.includes(one))).toBe(true);
});
