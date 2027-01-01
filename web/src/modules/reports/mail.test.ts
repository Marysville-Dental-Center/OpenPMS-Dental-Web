// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { run } from "./made-up/runs.mjs";
import { cardText, ordinal, piecesOf } from "./mail";

test("the place of a number in words", () => {
  expect([1, 2, 3, 4, 11, 12, 13, 21, 42, 100, 111].map(ordinal)).toEqual([
    "1st",
    "2nd",
    "3rd",
    "4th",
    "11th",
    "12th",
    "13th",
    "21st",
    "42nd",
    "100th",
    "111th",
  ]);
});

test("the text of a card", () => {
  const message = "Dear ?FName, Happy ?AgeOrdinal Birthday! Now you are ?Age. Bye, ?FName";
  expect(cardText(message, { name: "$& Ada", age: 43 })).toBe(
    "Dear $& Ada, Happy 43rd Birthday! Now you are 43. Bye, $& Ada",
  );
});

test("who has no address gets no card, and a card has the name that somebody prefers", () => {
  const [table] = run("Birthdays", {}, "2027-01-12")?.Tables ?? [];
  if (!table) throw new Error("no table");
  const { pieces, left } = piecesOf(table, "Dear ?FName");
  expect(pieces.map(({ name, body }) => [name, body])).toEqual([
    ["Ada Mockup", "Dear Addie"],
    ["Dan Stencil", "Dear Dan"],
  ]);
  expect(left).toEqual([{ key: "913 2", name: "Finn Blank", why: "No address" }]);
});
