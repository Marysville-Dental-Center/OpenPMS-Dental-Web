// SPDX-License-Identifier: AGPL-3.0-or-later
// What the questions of a copy and a clear say, word for word as in the Windows app.
import { expect, test } from "vitest";
import { clearTexts } from "./ClearPanel";
import { copyTitle, effectTexts } from "./CopyPanel";
import type { Effect } from "./effect";
import type { People } from "./people";

const people = { names: { provider: () => ({ num: 2, name: "HYG" }) } } as unknown as People;
const effect = (more: Partial<Effect>): Effect => ({
  days: 0,
  made: 0,
  removed: 0,
  kept: 0,
  holidays: 0,
  ignored: 0,
  losing: new Map(),
  idle: 0,
  ...more,
});
const copied = (more: Partial<Effect>, isReplacing = true) => effectTexts(effect(more), isReplacing, people).join(" ");

test("what a copy adds, deletes first and leaves", () => {
  expect(copied({ days: 1, made: 1 })).toBe("1 entry on 1 day will be added.");
  expect(copied({ days: 4, made: 16, removed: 15, holidays: 1, ignored: 2, losing: new Map([["p2", 4]]) })).toBe(
    "16 entries on 4 days will be added. 15 entries already there will be deleted first. Nothing will be copied for these, but their entries will be deleted: HYG (4). 1 holiday will stay. 2 days are holidays and will get hours all the same, because the notes aren't copied.",
  );
  expect(copied({ days: 1, made: 2, kept: 3 }, false)).toBe(
    "2 entries on 1 day will be added. 3 entries already there will stay beside the new ones.",
  );
  expect(copied({ removed: 1 })).toBe("Nothing will be added. 1 entry already there will be deleted first.");
  expect(copied({})).toBe("There is nothing to copy, and nothing that would be replaced.");
  expect(copied({ kept: 2, holidays: 2 }, false)).toBe(
    "There is nothing to copy, and nothing that would be replaced. 2 holidays will stay. Holidays are changed by hand.",
  );
});

test("what the question about a copy names", () => {
  const week = { from: "2027-01-04", to: "2027-01-08" };
  expect(copyTitle(week, "2027-01-11", 1)).toBe("Copy the schedule of 01/04/2027 - 01/08/2027 to 01/11/2027?");
  expect(copyTitle({ from: "2027-01-04", to: "2027-01-04" }, "2027-01-11", 3)).toBe(
    "Copy the schedule of 01/04/2027 to the days from 01/11/2027, 3 times?",
  );
});

test("what a clear deletes and leaves", () => {
  expect(clearTexts({ removed: 1, days: 1, holidays: 0 })).toEqual(["1 entry on 1 day will be deleted."]);
  expect(clearTexts({ removed: 6, days: 5, holidays: 2 }).join(" ")).toBe(
    "6 entries on 5 days will be deleted. 2 holidays will stay.",
  );
  expect(clearTexts({ removed: 0, days: 0, holidays: 0 })).toEqual(["There is nothing to clear in these days."]);
});
