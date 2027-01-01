// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import {
  asksReadOnly,
  changesOf,
  choicesOf,
  closingBody,
  copyText,
  draftOf,
  faultOf,
  isUnchanged,
  newBody,
  prioritiesOf,
  replyTo,
  savingBody,
  usualPriority,
  withDone,
  withNew,
  withText,
} from "./edit";
import { editing, note, practice, task } from "./invented";
import { dayAndTime } from "./times";

const how = { isByUser: true, usesRepeating: false };
const shared = { isByUser: false, usesRepeating: false };
const saving = { ...how, copyTo: [], hasNotesChanged: false, isSending: false, isInOthersInbox: false };
const names = [{ Kind: "Claim" as const, Num: 12, Text: "claim #12", Name: "claim of 01/04/2027" }];

test("a save says only what was changed, with the numbers of the records", () => {
  const data = editing({ Descript: "Ask about claim #12" }, { References: names });
  const draft = draftOf(data, how);
  expect(draft.text).toBe("Ask about claim of 01/04/2027");
  expect(changesOf(draft, data, how)).toEqual({});
  expect(changesOf({ ...draft, text: `${draft.text} today`, category: 21 }, data, how)).toEqual({
    Descript: "Ask about claim #12 today",
    Category: 21,
  });
  // The same moment, written in another way, is no change.
  expect(changesOf({ ...draft, entry: "2027-01-12T16:55:00Z" }, data, how)).toEqual({});
});

test("New and Done", () => {
  const draft = draftOf(editing({ TaskStatus: "New" }), shared);
  expect(draft).toMatchObject({ isNew: true, isDone: false });
  expect(withDone(draft, true)).toMatchObject({ isNew: false, isDone: true });
  expect(withNew(withDone(draft, true), true)).toMatchObject({ isNew: true, isDone: false });
  // With marks for each user, and in a task that popped up, opening is reading.
  expect(draftOf(editing({ TaskStatus: "New" }), how).isNew).toBe(false);
  expect(draftOf(editing({ TaskStatus: "New" }), shared, { hasPoppedUp: true }).isNew).toBe(false);
});

test("the status that is saved", () => {
  const fresh = editing({ TaskStatus: "New" });
  const done = editing({ TaskStatus: "Done", DateTimeFinished: "2027-01-12T10:00:00-08:00" });
  const status = (data: typeof done, change: object, which = how) =>
    changesOf({ ...draftOf(data, which), ...change }, data, which).TaskStatus;
  expect(status(fresh, {})).toBeUndefined();
  expect(status(fresh, { isNew: false }, shared)).toBe("Viewed");
  expect(status(fresh, { isDone: true })).toBe("Done");
  expect(status(done, { isDone: false })).toBe("Viewed");
  expect(status(done, { isNew: true, isDone: false }, shared)).toBe("New");
  // Sent to another list, a done task is open again.
  expect(status(done, { list: 102 })).toBe("Viewed");
  // And so it is when somebody writes in it.
  expect(withText(draftOf(done, how), "More", true).isDone).toBe(false);
});

test("the time at which it was done is the API's, unless one was typed", () => {
  const data = editing();
  const draft = withDone(draftOf(data, how), true);
  expect(changesOf(draft, data, how)).toEqual({ TaskStatus: "Done" });
  const time = "2027-01-11T17:00:00-08:00";
  expect(changesOf({ ...draft, finished: time }, data, how)).toEqual({ TaskStatus: "Done", DateTimeFinished: time });
});

test("marks, and who is told", () => {
  const data = editing();
  const draft = draftOf(data, how);
  expect(savingBody(draft, data, saving)).toEqual({ MarkRead: true });
  expect(savingBody({ ...draft, isNew: true }, data, saving)).toEqual({ MarkUnread: true });
  expect(savingBody({ ...draft, isNew: true }, data, { ...saving, isInOthersInbox: true })).toEqual({ MarkRead: true });
  expect(savingBody({ ...draft, isDone: true }, data, saving)).toEqual({ TaskStatus: "Done" });
  expect(savingBody({ ...draft, list: 102 }, data, { ...saving, isSending: true, copyTo: [110] })).toEqual({
    TaskListNum: 102,
    CopyToTaskListNums: [110],
    Notify: true,
    MarkRead: true,
  });
  const done = editing({ TaskStatus: "Done" });
  expect(savingBody({ ...draftOf(done, how), isDone: false }, done, { ...saving, hasNotesChanged: true })).toEqual({
    TaskStatus: "Viewed",
    Notify: true,
    NotesChanged: true,
    MarkRead: true,
  });
  expect(closingBody(data, false)).toBeNull();
  expect(closingBody(data, true)).toEqual({ NotesChanged: true });
  expect(closingBody(done, true)).toEqual({ NotesChanged: true, TaskStatus: "Viewed", Notify: true });
});

test("a reminder", () => {
  const data = editing({ ReminderGroupId: "a", ReminderType: ["Weekly", "Monday"], ReminderFrequency: 2 });
  const draft = draftOf(data, how);
  expect(draft.reminding).toEqual({ repeat: "Weekly", every: "2", days: ["Monday"] });
  expect(changesOf(draft, data, how)).toEqual({});
  expect(changesOf({ ...draft, reminding: null }, data, how)).toEqual({ ReminderType: [], ReminderFrequency: 0 });
  expect(changesOf({ ...draft, reminding: { repeat: "Daily", every: "3", days: ["Monday"] } }, data, how)).toEqual({
    ReminderType: ["Daily"],
    ReminderFrequency: 3,
  });
  expect(faultOf({ ...draft, reminding: { repeat: "Weekly", every: "0", days: [] } })).toBe(
    "Reminder frequency must be a positive number.",
  );
  expect(faultOf({ ...draft, reminding: { repeat: "Weekly", every: "1", days: [] } })).toMatch(/at least one day/);
  expect(faultOf({ ...draft, entry: null })).toBe("Please fix Date/Time Task.");
});

test("what is refused before a save", () => {
  const draft = draftOf(editing(), how);
  expect(faultOf(draft)).toBeNull();
  expect(faultOf(draft, { entry: true })).toBe("Please fix Date/Time Task.");
  expect(faultOf({ ...draft, text: " " })).toBe("Please enter a description.");
  expect(faultOf({ ...draft, text: "", list: undefined })).toMatch(/^Since no task list is selected/);
  expect(faultOf({ ...draft, list: null })).toBeNull();
  const data = editing({ IsReadOnly: true });
  expect(asksReadOnly(draftOf(data, how), data)).toBe(false);
  expect(asksReadOnly({ ...draftOf(data, how), isReadOnly: false }, data)).toBe(true);
});

test("a new task takes its notes and attachments with it", () => {
  const draft = {
    ...draftOf(editing({ TaskNum: 0, Descript: "", DateTimeEntry: null }), how),
    text: "Call",
    list: 102,
  };
  const body = newBody(
    draft,
    {
      notes: [{ text: "Twice", time: null }],
      attachments: [{ description: "Letter", document: 40, text: "" }],
    },
    { ...how, copyTo: [110], isRepeating: false },
  );
  expect(body).toMatchObject({
    TaskListNum: 102,
    Descript: "Call",
    TaskStatus: "New",
    Notes: [{ Note: "Twice", DateTimeNote: null }],
    Attachments: [{ Description: "Letter", DocNum: 40, TextValue: "" }],
    CopyToTaskListNums: [110],
  });
  expect(body).not.toHaveProperty("MarkUnread");
  expect(body).not.toHaveProperty("DateTimeEntry");
});

test("priorities", () => {
  const all = prioritiesOf(practice.Defs);
  expect(all.map(({ ItemName }) => ItemName)).toEqual(["Urgent", "Reminder", "Normal"]);
  expect(usualPriority(all, false)).toBe(13);
  expect(usualPriority(all, true)).toBe(12);
  expect(usualPriority(all.slice(0, 1), true)).toBe(11);
  expect(usualPriority([], false)).toBeNull();
  // Whoever has one that was hidden since keeps it.
  expect(choicesOf(practice.Defs, "TaskPriorities", 14).at(-1)?.ItemName).toBe("Blue (Hidden)");
  expect(choicesOf(practice.Defs, "TaskPriorities", 11)).toHaveLength(3);
});

test("whom Reply goes to", () => {
  expect(replyTo(editing({ UserNum: 2 }), 1)).toBe(2);
  expect(replyTo(editing({ UserNum: 1 }), 1)).toBeNull();
  expect(replyTo(editing({ UserNum: 1 }, { Notes: [note(1, 4, "a"), note(2, 2, "b"), note(3, 1, "c")] }), 1)).toBe(2);
  expect(replyTo(editing({ UserNum: 2 }, { Notes: [note(3, 1, "c")] }), 1)).toBeNull();
  expect(replyTo(editing({ UserNum: 2 }, { TaskList: null }), 1)).toBeNull();
});

test("the text of Copy", () => {
  const data = editing(
    { ObjectType: "Patient", KeyNum: 7, Descript: "Ask about claim #12" },
    { Notes: [note(1, 1, "Done so")], References: names },
  );
  const user = (number: number | null | undefined) =>
    practice.Userods.find((one) => one.UserNum === number)?.UserName ?? "";
  expect(copyText(data, "Demo, Ines", user, dayAndTime)).toBe(
    `Tasknum #900 - Patnum #7\r\n01/12/2027 8:55 AM - Demo, Ines - F. Draft - Ask about claim of 01/04/2027\r\n${"-".repeat(50)}\r\n==R. Muster - 01/12/2027 9:10 AM - Done so`,
  );
});

test("a version of its own after a note isn't somebody else's change", () => {
  const shown = task({ SecDateTEdit: "2027-01-12T09:00:00-08:00" });
  expect(isUnchanged(shown, { ...shown, SecDateTEdit: "2027-01-12T09:10:00-08:00" })).toBe(true);
  expect(isUnchanged(shown, { ...shown, Descript: "Theirs" })).toBe(false);
});
