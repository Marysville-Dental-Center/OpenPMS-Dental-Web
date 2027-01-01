// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { mine } from "./invented";
import { comingUp, DueReminders, isHeard, isSeen, newCount, remindersUntil } from "./mine";

const now = "2027-01-12T11:00:00-08:00";
const reminder = (TaskNum: number, time: string, more: object = {}) =>
  mine({ TaskNum, ReminderGroupId: "a", ReminderType: ["Once"], DateTimeEntry: `2027-01-12T${time}:00-08:00` }, more);
const numbers = (items: readonly { Task: { TaskNum?: number } }[]) => items.map(({ Task }) => Task.TaskNum);

test("the number beside Tasks", () => {
  const items = [mine(), mine({}, { IsNew: false }), mine({}, { IsListArchived: true }), reminder(5, "08:00")];
  expect(newCount(items, { usesRepeating: false, now })).toBe(1);
  // Practices with the older repeating lists have no reminders: there it is a task like others, from its time on.
  expect(newCount([...items, reminder(6, "12:00")], { usesRepeating: true, now })).toBe(2);
});

test("beside the book: one's reminders up to the end of the day, also read ones and those that are overdue", () => {
  const items = [
    mine({ TaskNum: 9 }),
    reminder(5, "23:59"),
    reminder(6, "08:00", { IsNew: false }),
    reminder(7, "08:00", { IsListArchived: true }),
    mine({ TaskNum: 8, ReminderGroupId: "b", ReminderType: ["Once"], DateTimeEntry: "2027-01-13T00:00:00-08:00" }),
    mine({ TaskNum: 4, ReminderGroupId: "c", ReminderType: ["Daily"], DateTimeEntry: "2026-12-30T09:00:00-08:00" }),
  ];
  expect(numbers(remindersUntil(items, { usesRepeating: false, day: "2027-01-12" }))).toEqual([4, 6, 5]);
  expect(remindersUntil(items, { usesRepeating: true, day: "2027-01-12" })).toEqual([]);
});

test("what comes up when the server says so", () => {
  const items = [
    mine({ TaskNum: 1, UserNum: 2 }),
    mine({ TaskNum: 2, UserNum: 1 }),
    mine({ TaskNum: 3, UserNum: 1 }, { LastNoteUserNum: 2 }),
    mine({ TaskNum: 4, UserNum: 2 }, { LastNoteUserNum: 1 }),
    reminder(5, "12:00"),
    reminder(6, "10:00", { LastNoteUserNum: 1 }),
  ];
  expect(numbers(comingUp(items, { me: 1, usesRepeating: false, now }))).toEqual([1, 3, 6]);
  const blocked = mine({}, { IsListBlocked: true });
  expect(isSeen(blocked)).toBe(false);
  expect([isHeard(blocked, true), isHeard(blocked, false), isHeard(mine(), false)]).toEqual([true, false, true]);
});

test("reminders by the clock, each once", () => {
  const due = new DueReminders();
  const read = { IsNew: false };
  const items = [
    reminder(1, "09:00"),
    reminder(2, "09:30", read),
    reminder(3, "11:01", read),
    reminder(4, "11:20", read),
    reminder(5, "11:30"),
  ];
  const at = (time: string) => numbers(due.take(items, `2027-01-12T${time}:00-08:00`));
  expect(at("11:00")).toEqual([1]);
  expect(at("11:00")).toEqual([]);
  expect(at("11:01")).toEqual([3]);
  // The computer slept: only what is still new.
  expect(at("11:45")).toEqual([5]);
  expect(at("11:46")).toEqual([]);
  // The same task for another time is another reminder.
  expect(numbers(due.take([reminder(1, "11:47")], "2027-01-12T11:47:00-08:00"))).toEqual([1]);
});
