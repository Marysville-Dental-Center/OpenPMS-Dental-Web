// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import type { TaskList } from "./answers";
import { task, tree, treeList } from "./invented";
import { afterPaste, asksForFilters, copyFault, pasteAt, treeOf } from "./paste";
import { atTop, inList } from "./question";

const today = "2027-01-12";
const main = atTop("Main", today);
const cut = (more: object = {}) => ({
  task: task({ DateTask: "2027-01-05", DateType: "Day", ...more }),
  etag: '"1"',
  isCut: true,
});
const held = (more: TaskList = {}) => ({
  list: { TaskListNum: 111, Parent: 110, DateTL: null, DateType: "None", ...more } as TaskList,
  etag: '"2"',
});

test("a task that was cut is moved, and is a copy after that", () => {
  const moved = pasteAt(cut(), inList(main, 110));
  expect(moved).toEqual({
    kind: "move",
    etag: '"1"',
    inputs: {
      Path: { TaskNum: 900 },
      Body: { TaskListNum: 110, DateTask: "2027-01-05", DateType: "Day", IsRepeating: false, Reason: "Cut" },
    },
  });
  expect(pasteAt(cut(), inList(main, 101))).toEqual({ kind: "nothing" });
  const again = afterPaste(cut(), false);
  expect(again).toMatchObject({ isCut: false });
  expect(again && pasteAt(again, main)).toMatchObject({
    kind: "copy",
    inputs: { Body: { TaskListNum: null, DateTask: null, DateType: "None" } },
  });
});

test("the dates of the older tabs", () => {
  const body = (place: typeof main) => {
    const pasted = pasteAt(cut({ TaskListNum: 110 }), place);
    return "inputs" in pasted ? pasted.inputs.Body : null;
  };
  expect(body(atTop("Week", today))).toMatchObject({ DateTask: today, DateType: "Week", IsRepeating: false });
  expect(body(inList(atTop("Week", today), 130))).toMatchObject({ DateTask: null, DateType: "None" });
  expect(body(atTop("Repeating", today))).toMatchObject({ DateTask: null, DateType: "Day", IsRepeating: true });
});

test("one open task for an appointment", () => {
  const about = { ObjectType: "Appointment", KeyNum: 30 } as const;
  expect(copyFault(task(about), false)).toMatch(/Appointments attached/);
  expect(copyFault(task(about), true)).toBeNull();
  expect(copyFault(task({ ...about, TaskStatus: "Done" }), false)).toBeNull();
  expect(afterPaste(cut(about), false)).toBeNull();
  expect(afterPaste(cut(about), true)).toMatchObject({ isCut: false });
  expect(afterPaste(held(), true)).toBeNull();
});

test("a list", () => {
  expect(pasteAt(held(), main)).toMatchObject({
    kind: "moveList",
    inputs: {
      Path: { TaskListNum: 111 },
      Body: { Parent: null, FromParent: 110, DateTL: null, DateType: "None", IsRepeating: false, ClearDates: false },
    },
  });
  expect(pasteAt(held(), atTop("Repeating", today))).toMatchObject({
    inputs: { Body: { IsRepeating: true, ClearDates: true } },
  });
  expect(pasteAt(held(), inList(main, 111))).toMatchObject({ kind: "no" });
  expect(pasteAt(held(), atTop("User", today))).toMatchObject({ kind: "no" });
  expect(pasteAt(cut(), atTop("User", today))).toMatchObject({ kind: "no" });
});

test("asking because of a filter", () => {
  const on = { isPracticeFiltering: true, isFiltered: false };
  expect(treeOf(tree, 110).map(({ TaskListNum }) => TaskListNum)).toEqual([110, 111, 113, 112]);
  expect(asksForFilters(tree, 110, null, on)).toBe(false);
  expect(asksForFilters(tree, 110, null, { ...on, isFiltered: true })).toBe(true);
  // Into its own: what is in it stays, so there is nothing to ask.
  expect(asksForFilters(tree, 110, 112, { ...on, isFiltered: true })).toBe(false);
  const filtered = [...tree, treeList(130, "North", { Parent: 112, GlobalTaskFilterType: "Region" })];
  expect(asksForFilters(filtered, 110, null, on)).toBe(true);
  expect(asksForFilters(filtered, 110, null, { ...on, isPracticeFiltering: false })).toBe(false);
  const round = [treeList(1, "One", { Parent: 2 }), treeList(2, "Two", { Parent: 1 })];
  expect(treeOf(round, 1)).toHaveLength(2);
});
