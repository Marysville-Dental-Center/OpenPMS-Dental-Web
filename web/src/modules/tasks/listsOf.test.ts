// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { practice, tree, treeList } from "./invented";
import { above, allIn, blockable, blocksBody, branches, choicesFor, tick, ticked } from "./listsOf";

const names = (about: "None" | "Patient" | "Appointment", typed = "", more: object = {}) =>
  choicesFor(tree, practice.Userods, { about, hasAll: false, typed, inbox: null, ...more }).map(({ name }) => name);

test("where a task can go depends on whom it is about", () => {
  expect(names("None")).toEqual(["Inbox of F. Draft", "Inbox of R. Muster"]);
  expect(names("Patient")).toEqual(["Laboratory"]);
  expect(names("Appointment")).toEqual(["Crowns", "Inbox of F. Draft", "Inbox of R. Muster"]);
  expect(names("None", "", { hasAll: true })).toHaveLength(7);
});

test("one's own inbox stands first", () => {
  expect(names("None", "", { inbox: 101 })).toEqual(["My Inbox: Inbox of R. Muster", "Inbox of F. Draft"]);
  expect(names("None", "my", { inbox: 101 })).toEqual(["My Inbox: Inbox of R. Muster"]);
  expect(names("None", "draft", { inbox: 101 })).toEqual(["Inbox of F. Draft"]);
});

test("found by name, then by the path", () => {
  const all = { hasAll: true };
  expect(names("None", "crown", all)).toEqual(["Crowns", "Crowns of today"]);
  expect(names("None", "lab", all)).toEqual(["Laboratory", "Crowns", "Crowns of today", "Dentures"]);
  const [found] = choicesFor(tree, [], { about: "None", hasAll: true, typed: "today", inbox: null });
  expect(found?.path).toBe("Laboratory > Crowns");
});

test("copies that a repeating list has left aren't offered", () => {
  const lists = [treeList(1, "Clean", { IsRepeating: true }), treeList(2, "Clean"), treeList(3, "Other")];
  const found = choicesFor(lists, [], { about: "None", hasAll: true, typed: "", inbox: null });
  expect(found.map(({ number }) => number)).toEqual([1, 3]);
});

test("lists that are each other's parent do no harm", () => {
  const [one, two] = [treeList(1, "One", { Parent: 2 }), treeList(2, "Two", { Parent: 1 })];
  expect(above([one, two], one)).toEqual([two]);
  expect(branches([one, two])).toEqual([]);
});

test("blocking pop-ups", () => {
  const shown = blockable(tree);
  expect(shown.map(({ list }) => list.Descript)).toEqual(["Inbox of R. Muster", "Laboratory"]);
  expect(allIn(shown)).toEqual([101, 110, 111, 112, 113]);
  const [, laboratory] = shown;
  if (!laboratory) throw new Error("There is one.");
  const before = ticked(shown, new Set([113]));
  expect([...before]).toEqual([113]);
  // All in it: then it is ticked itself.
  const all = tick(shown, before, laboratory, true);
  expect([...all].sort()).toEqual([110, 111, 112, 113]);
  const [crowns] = laboratory.children;
  if (!crowns) throw new Error("There is one.");
  const some = tick(shown, all, crowns, false);
  expect([...some]).toEqual([113]);
  expect(blocksBody(shown, some).Items.map(({ Fkey, ValueString }) => [Fkey, ValueString])).toEqual([
    [101, "0"],
    [110, "0"],
    [111, "0"],
    [112, "0"],
    [113, "1"],
  ]);
});
