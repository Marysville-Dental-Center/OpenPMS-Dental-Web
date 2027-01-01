// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import type { Task, TaskRow } from "./answers";
import { listRow, note, practice, taskRow, withPrefs } from "./invented";
import { aboutWords, earlierNotes, findLists, listWords, shownOf, taskWords } from "./rowsOf";

const ines = { IsGone: false, PatNum: 7, LName: "Demo", FName: "Ines", Preferred: "", MiddleI: "" };
const words = (task: Task, more: Partial<TaskRow> = {}, isOpen = false) =>
  taskWords(taskRow(task, more), "Main", practice, [], { today: "2027-01-13", isOpen });

test("a list", () => {
  const row = listRow(
    110,
    "Laboratory",
    { DateTL: "2027-01-11", DateType: "Week" },
    { Above: ["Office", "Work"], NewCount: 3 },
  );
  expect(listWords(row, "User")).toMatchObject({
    name: "Laboratory",
    above: "Office / Work",
    dated: "Week of 01/11/2027",
    count: 3,
  });
  // On the page of that week it needs no date, and in the tree no path.
  expect(listWords(row, "Week")).toMatchObject({ above: "", dated: "" });
  expect(listWords(listRow(1, "A", { DateTL: "2027-01-01", DateType: "Month" }), "Main").dated).toBe("January");
});

test("whom a task is about", () => {
  const appointment = {
    AptNum: 30,
    AptStatus: "Scheduled",
    AptDateTime: "2027-01-14T10:30:00-08:00",
    ProcDescript: "Crown",
    Note: "",
  } as const;
  const about = (ObjectType: Task["ObjectType"], About: TaskRow["About"]) =>
    aboutWords(taskRow({ ObjectType: ObjectType ?? "None", KeyNum: 7 }, { About }));
  expect(about("Patient", ines)).toBe("Demo, Ines");
  expect(about("Patient", { IsGone: true, PatNum: null })).toBe("(patient deleted)");
  expect(about("Appointment", { ...ines, Appointment: appointment })).toBe("Demo, Ines 01/14/2027 10:30 AM Crown");
  expect(about("Appointment", { ...ines, Appointment: { ...appointment, AptStatus: "UnschedList" } })).toBe(
    "Demo, Ines Unscheduled Crown",
  );
  expect(about("Appointment", { IsGone: true, PatNum: null })).toBe("(appointment deleted)");
  expect(aboutWords(taskRow())).toBe("");
});

test("a task", () => {
  expect(words({ PriorityDefNum: 11 }, { IsUnread: true })).toMatchObject({
    author: "F. Draft",
    time: "Yesterday",
    exact: "01/12/2027 8:55 AM",
    priority: "Urgent",
    color: "#ff0000",
    category: "",
    isNew: true,
    isDone: false,
  });
  expect(
    words({ TaskStatus: "Done", DateTimeFinished: "2027-01-12T10:00:00-08:00" }, { IsUnread: true }),
  ).toMatchObject({
    isNew: false,
    isDone: true,
    done: "01/12/2027",
  });
  // The text names the writer itself.
  expect(words({ Descript: "==R. Muster: call" }).author).toBe("");
  const shared = withPrefs({ TaskCategoryShow: "1" });
  expect(
    taskWords(taskRow({ TaskStatus: "New", Category: 21 }), "New", shared, [], { today: "2027-01-12", isOpen: false }),
  ).toMatchObject({
    isNew: true,
    category: "Laboratory",
    list: "Inbox of R. Muster",
  });
});

test("a collapsed row shows the beginning and the last note", () => {
  const long = "a".repeat(260);
  const Notes = [note(1, 2, "First"), note(2, 1, "Second")];
  const closed = words({ Descript: long }, { Notes, NoteCount: 5 });
  expect(closed.text).toBe(`${"a".repeat(250)}(...)`);
  expect(closed.notes).toEqual([
    { number: 2, author: "R. Muster", time: "Yesterday", exact: "01/12/2027 9:10 AM", text: "Second" },
  ]);
  expect(closed).toMatchObject({ isLong: true, noteCount: 5 });
  const open = words({ Descript: long }, { Notes, NoteCount: 5 }, true);
  expect(open.text).toBe(long);
  expect(open.notes).toHaveLength(2);
  expect(earlierNotes(open)).toBe("(3 earlier notes: open the task to read them)");
  expect(words({}, { Notes: Notes.slice(0, 1), NoteCount: 1 }).isLong).toBe(false);
  // Words of its own stand for everything.
  expect(words({ DescriptOverride: "Short" }, { Notes, NoteCount: 2 })).toMatchObject({
    text: "Short",
    notes: [],
    noteCount: 0,
  });
});

test("finding a list, and how many are shown", () => {
  const lists = ["Front desk", "Laboratory", "Old laboratory"].map((name) => ({ name }));
  expect(findLists(lists, " LAB ").map(({ name }) => name)).toEqual(["Laboratory", "Old laboratory"]);
  expect(findLists([...lists].reverse(), "lab").map(({ name }) => name)).toEqual(["Laboratory", "Old laboratory"]);
  expect(findLists(lists, "")).toBe(lists);
  expect(shownOf(500, 612)).toBe("500 of 612 tasks are shown.");
  expect(shownOf(5, 5)).toBeNull();
});
