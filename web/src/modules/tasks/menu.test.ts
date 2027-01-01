// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import type { Permission } from "../../app/rights";
import { listRow, me, note, task, taskRow } from "./invented";
import { addListBlocked, addTaskBlocked, listMenu, markReadFault, type Situation, taskMenu } from "./menu";

const here = (more: Partial<Situation> = {}, missing: readonly Permission[] = []): Situation => ({
  tab: "Main",
  list: 110,
  me,
  held: null,
  missing: (one) => (missing.includes(one) ? { needs: one } : {}),
  may: (one) => !missing.includes(one),
  ...more,
});
/** What can't be done. */
const blocked = (menu: object) =>
  Object.entries(menu)
    .filter(([, { needs, why }]) => needs || why)
    .map(([name]) => name);

test("a task that anybody may change", () => {
  expect(blocked(taskMenu(taskRow(), true, here()))).toEqual(["paste", "toMeAndGo", "go", "attachment"]);
  const held = { task: task(), etag: "", isCut: true };
  const row = taskRow(
    { ObjectType: "Patient", KeyNum: 7 },
    { Attachments: [{ TaskAttachmentNum: 1, DocNum: null, Description: "a" }] },
  );
  expect(blocked(taskMenu(row, true, here({ held })))).toEqual([]);
  expect(taskMenu(row, true, here({}, ["TaskDelete"])).delete).toEqual({ needs: "TaskDelete" });
  expect(blocked(taskMenu(row, false, here({ held, me: { ...me, inbox: null } })))).toEqual([
    "priority",
    "toMe",
    "toMeAndGo",
  ]);
});

test("a read-only task", () => {
  const without = (more: object = {}) => here(more, ["EditReadOnlyTasks"]);
  const row = taskRow({ IsReadOnly: true, TaskListNum: 110, ObjectType: "Patient", KeyNum: 7 });
  const may = (one: typeof row) => {
    const menu = blocked(taskMenu(one, true, without()));
    return ["done", "delete", "priority", "toMe"].filter((name) => !menu.includes(name));
  };
  expect(may(row)).toEqual([]);
  // Its author may say that it is done; who has it in the inbox may take it on.
  expect(may({ ...row, Task: { ...row.Task, UserNum: me.UserNum } })).toEqual(["done"]);
  expect(may({ ...row, Task: { ...row.Task, TaskListNum: me.inbox } })).toEqual(["done", "toMe"]);
  expect(blocked(taskMenu(row, true, here()))).toEqual(["priority", "cut", "paste", "delete", "attachment"]);
  const own = taskRow({ IsReadOnly: true, UserNum: 1, TaskListNum: 101 }, { Notes: [note(1, 2, "An answer")] });
  expect(blocked(taskMenu(own, true, without()))).not.toContain("toMe");
});

test("where nothing is moved", () => {
  const held = { task: task(), etag: "", isCut: false };
  expect(blocked(taskMenu(taskRow(), true, here({ tab: "New", list: null, held })))).toEqual(
    expect.arrayContaining(["cut", "delete", "paste"]),
  );
  expect(taskMenu(taskRow(), true, here({ tab: "User", list: null, held })).paste.why).toMatch(/one of your lists/);
});

test("a list", () => {
  const row = listRow(110, "Laboratory");
  const archived = listRow(120, "Old things", { TaskListStatus: "Archived" });
  expect(blocked(listMenu(row, here()))).toEqual(["paste", "unsubscribe", "unarchive"]);
  expect(blocked(listMenu(row, here({ tab: "User" })))).toEqual(["paste", "subscribe", "archive", "unarchive"]);
  expect(blocked(listMenu(archived, here()))).toEqual(["paste", "unsubscribe", "archive"]);
});

test("adding", () => {
  expect(addListBlocked(here())).toEqual({});
  expect(addListBlocked(here({}, ["TaskListCreate"]))).toEqual({ needs: "TaskListCreate" });
  expect(addListBlocked(here({ tab: "User", list: null })).why).toMatch(/trunk of the user tab/);
  expect(addListBlocked(here({ tab: "User" }))).toEqual({});
  expect(addListBlocked(here({ tab: "Patient" })).why).toMatch(/Patient Tasks/);
  expect(addTaskBlocked("Week").why).toMatch(/repeating task here/);
  expect(addTaskBlocked("New")).toEqual({});
});

test("marking as read", () => {
  const now = "2027-01-12T11:00:00-08:00";
  const at = { tab: "Main", inboxUserNum: null, me, isByUser: true, now } as const;
  const later = { ReminderGroupId: "a", ReminderType: ["Once" as const], DateTimeEntry: "2027-01-12T11:05:00-08:00" };
  expect(markReadFault(taskRow(), at)).toBeNull();
  expect(markReadFault(taskRow(), { ...at, inboxUserNum: 2 })).toMatch(/someone else's inbox/);
  expect(markReadFault(taskRow({}, { IsUnread: true }), { ...at, inboxUserNum: 2, tab: "Patient" })).toBeNull();
  expect(markReadFault(taskRow(later, { IsUnread: true }), at)).toMatch(/future Reminders/);
  expect(markReadFault(taskRow(later, { IsUnread: true }), { ...at, isByUser: false })).toBeNull();
});
