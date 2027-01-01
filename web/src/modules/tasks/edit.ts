// SPDX-License-Identifier: AGPL-3.0-or-later
// A task while it is edited: what its fields hold, what is asked and refused before a save, and what the API is told (FormTaskEdit.cs).
import type { Schemas } from "../../api/types";
import { defsOf, type ListRows } from "../../app/lists";
import { type DateType, type Editing, isSame, type Note, type Practice, type Task } from "./answers";
import { type Named, named, stored } from "./names";
import { isReminder, type Reminding, remindingBody, remindingFault, remindingOf } from "./reminder";

type Body = Schemas["TaskChange"];
type NewBody = Schemas["TaskNew"];

export interface Draft {
  /** With the names of the records, as it stands on the screen. */
  text: string;
  short: string;
  /** null: in no list. Undefined: a new task for which none is chosen yet. */
  list: number | null | undefined;
  about: { type: Schemas["TaskObjectType"]; number: number | null };
  priority: number | null;
  category: number | null;
  /** The time at which it was made; of a reminder, the time at which it is due. */
  entry: string | null;
  finished: string | null;
  isNew: boolean;
  isDone: boolean;
  isReadOnly: boolean;
  reminding: Reminding | null;
  author: number | null;
  /** Of the older lists of a day, a week and a month. */
  date: string | null;
  dateType: DateType;
  /** It was made by a repeating task, and still counts as that one's. */
  isFromRepeating: boolean;
}

/** What a practice has chosen, as far as it concerns one task. */
export interface How {
  /** Each user has marks of their own of what is new. Otherwise "new" is a status that all share. */
  isByUser: boolean;
  usesRepeating: boolean;
}

/** Of a task about an appointment or a patient that is taken away: nothing. */
const aboutOf = ({ ObjectType = "None", KeyNum }: Task): Draft["about"] => ({
  type: ObjectType,
  number: ObjectType === "None" ? null : KeyNum || null,
});

export const wordsOf = ({ Task, References }: Pick<Editing, "Task" | "References">): Named =>
  named(Task.Descript ?? "", References);

/** Whether it lies in the inbox of somebody else. Then the tick of New is not ours to set. */
export const isInOthersInbox = ({ InboxUserNum }: Pick<Editing, "InboxUserNum">, me: number): boolean =>
  Boolean(InboxUserNum) && InboxUserNum !== me;

/**
 * Who opens an unread task has read it: the tick of New is off, and the save takes the mark away. Where "new" is the status of all, it stays
 * until somebody takes the tick away, except in a task that popped up.
 */
export function draftOf(
  data: Pick<Editing, "Task" | "References">,
  { isByUser, usesRepeating }: How,
  { hasPoppedUp = false } = {},
): Draft {
  const { Task } = data;
  return {
    text: wordsOf(data).text,
    short: Task.DescriptOverride ?? "",
    list: Task.TaskListNum || null,
    about: aboutOf(Task),
    priority: Task.PriorityDefNum || null,
    category: Task.Category || null,
    entry: Task.DateTimeEntry ?? null,
    finished: Task.DateTimeFinished ?? null,
    isNew: !isByUser && !hasPoppedUp && Task.TaskStatus === "New",
    isDone: Task.TaskStatus === "Done",
    isReadOnly: Task.IsReadOnly === true,
    reminding: isReminder(Task, usesRepeating) ? remindingOf(Task) : null,
    author: Task.UserNum || null,
    date: Task.DateTask ?? null,
    dateType: Task.DateType ?? "None",
    isFromRepeating: Boolean(Task.FromNum),
  };
}

type Def = ListRows["Defs"];
export const prioritiesOf = (defs: Practice["Defs"]): readonly Def[] => defsOf(defs, "TaskPriorities");

/** R marks the priority for reminders, D the usual one; where several have it, the last. Without a mark it is the last of all. */
export function usualPriority(priorities: readonly Def[], isForReminder: boolean): number | null {
  const marked = (mark: string) => priorities.filter(({ ItemValue }) => ItemValue === mark);
  const found = (isForReminder && marked("R")[0]) || marked("D").at(-1) || priorities.at(-1);
  return found?.DefNum ?? null;
}

export const noPriorities =
  "There are no task priorities in Setup, Definitions. There must be at least one in order to use the task system.";

/** The choices of a field: the ones in use, and the record's own also when it is hidden by now. */
export function choicesOf(defs: Practice["Defs"], category: string, own: number | null): readonly Def[] {
  return defsOf(defs, category, { withHidden: true })
    .filter(({ IsHidden, DefNum }) => !IsHidden || DefNum === own)
    .map((one) => (one.IsHidden ? { ...one, ItemName: `${one.ItemName} (Hidden)` } : one));
}

/** New and Done exclude each other. */
export const withNew = (draft: Draft, isNew: boolean): Draft => ({
  ...draft,
  isNew,
  isDone: draft.isDone && !isNew,
});
export const withDone = (draft: Draft, isDone: boolean): Draft => ({
  ...draft,
  isDone,
  isNew: draft.isNew && !isDone,
});

/** Who writes in a task that was done opens it again, so that others see what is new. */
export const withText = (draft: Draft, text: string, wasDone: boolean): Draft => ({
  ...draft,
  text,
  isDone: draft.isDone && !wasDone,
});

/** What can't be read as it was typed. */
export interface Unread {
  date?: boolean;
  entry?: boolean;
  finished?: boolean;
}

/** The first thing that stands in the way of a save. In the order of the window. */
export function faultOf(draft: Draft, unread: Unread = {}): string | null {
  if (unread.date) return "Please fix data entry errors first.";
  if (unread.entry || (draft.reminding && !draft.entry)) return "Please fix Date/Time Task.";
  if (unread.finished) return "Please fix Date/Time Finished.";
  if (draft.list === undefined) return "Since no task list is selected, Send to must be used.";
  if (!draft.text.trim()) return "Please enter a description.";
  return draft.reminding && remindingFault(draft.reminding);
}

/** Sent or saved, a read-only task asks whether it stays one. */
export const asksReadOnly = (draft: Draft, { Task }: Pick<Editing, "Task">): boolean =>
  Task.IsReadOnly === true && !draft.isReadOnly;
export const readOnlyQuestion = "Original task was read only. Set updated task to read only?";

const isSameTime = (one: string | null | undefined, other: string | null | undefined): boolean =>
  one === other || (one && other ? Date.parse(one) === Date.parse(other) : !one && !other);

const isSameReminding = (one: Reminding | null, other: Reminding | null): boolean =>
  JSON.stringify(one && remindingBody(one)) === JSON.stringify(other && remindingBody(other));

/** A done task that goes to another list is open again. */
function statusOf(draft: Draft, { TaskStatus, TaskListNum }: Task, { isByUser }: How): Schemas["TaskStatusEnum"] {
  const isSentOn = TaskStatus === "Done" && !isSame(draft.list, TaskListNum);
  if (draft.isDone && !isSentOn) return "Done";
  if (isSentOn) return "Viewed";
  if (isByUser) return TaskStatus === "Done" ? "Viewed" : (TaskStatus ?? "New");
  return draft.isNew ? "New" : "Viewed";
}

/** Only what differs from the task as it was read, so that nobody else's work is undone. */
export function changesOf(draft: Draft, data: Pick<Editing, "Task" | "References">, how: How): Body {
  const { Task } = data;
  const before = draftOf(data, how);
  const text = stored(draft.text, wordsOf(data).spans);
  const TaskStatus = statusOf(draft, Task, how);
  const wasDone = Task.TaskStatus === "Done";
  const body: Body = {};
  if (text !== (Task.Descript ?? "")) body.Descript = text;
  if (draft.short !== before.short) body.DescriptOverride = draft.short;
  if (!isSame(draft.list, before.list)) body.TaskListNum = draft.list ?? null;
  if (draft.about.type !== before.about.type || !isSame(draft.about.number, before.about.number)) {
    body.ObjectType = draft.about.type;
    body.KeyNum = draft.about.number;
  }
  if (!isSame(draft.priority, before.priority)) body.PriorityDefNum = draft.priority;
  if (!isSame(draft.category, before.category)) body.Category = draft.category;
  if (!isSameTime(draft.entry, before.entry)) body.DateTimeEntry = draft.entry;
  if (TaskStatus !== Task.TaskStatus) body.TaskStatus = TaskStatus;
  // Otherwise the API has the time at which it became done, or takes it away.
  if (TaskStatus === "Done" && draft.finished && !isSameTime(draft.finished, before.finished))
    body.DateTimeFinished = draft.finished;
  else if (TaskStatus !== "Done" && !wasDone && !isSameTime(draft.finished, before.finished))
    body.DateTimeFinished = draft.finished;
  if (draft.isReadOnly !== before.isReadOnly) body.IsReadOnly = draft.isReadOnly;
  if (!how.usesRepeating && !isSameReminding(draft.reminding, before.reminding))
    Object.assign(body, remindingBody(draft.reminding));
  if (!isSame(draft.author, before.author)) body.UserNum = draft.author;
  if (!isSameTime(draft.date, before.date)) body.DateTask = draft.date;
  if (draft.dateType !== before.dateType) body.DateType = draft.dateType;
  if (before.isFromRepeating && !draft.isFromRepeating) body.FromNum = null;
  return body;
}

export interface Saving extends How {
  /** More lists that it goes to. */
  copyTo: readonly number[];
  /** Notes were added, changed or deleted while it was open. */
  hasNotesChanged: boolean;
  /** By Send to or Reply. */
  isSending: boolean;
  isInOthersInbox: boolean;
}

/** All that the save says. What was sent on, or opened again by a note, its readers are told of. */
export function savingBody(
  draft: Draft,
  data: Pick<Editing, "Task" | "References">,
  { copyTo, hasNotesChanged, isSending, isInOthersInbox, ...how }: Saving,
): Body {
  const body = changesOf(draft, data, how);
  const isDone = (body.TaskStatus ?? data.Task.TaskStatus) === "Done";
  const isOpenedAgain = hasNotesChanged && !isDone && data.Task.TaskStatus === "Done";
  const isNotified = (isSending && (hasNotesChanged || Object.keys(body).length > 0)) || isOpenedAgain;
  const isUnread = !isDone && how.isByUser && draft.isNew && !isInOthersInbox;
  return {
    ...body,
    ...(copyTo.length > 0 && { CopyToTaskListNums: [...copyTo] }),
    ...(isNotified && { Notify: true }),
    ...(hasNotesChanged && { NotesChanged: true }),
    ...(!isDone && (isUnread ? { MarkUnread: true } : { MarkRead: true })),
  };
}

/** Who closes the window without a save after writing notes: the history gets its entry, and a done task is open again. */
export function closingBody({ Task }: Pick<Editing, "Task">, hasNotesChanged: boolean): Body | null {
  if (!hasNotesChanged) return null;
  return { NotesChanged: true, ...(Task.TaskStatus === "Done" && { TaskStatus: "Viewed", Notify: true }) };
}

export interface Added {
  notes: readonly { text: string; time: string | null }[];
  attachments: readonly { description: string; document: number | null; text: string }[];
}

/** A new task, with the notes and attachments that were added before the first save. */
export function newBody(
  draft: Draft,
  { notes, attachments }: Added,
  { copyTo, isByUser, usesRepeating, isRepeating }: Pick<Saving, "copyTo" | keyof How> & { isRepeating: boolean },
): NewBody {
  const isUnread = isByUser && draft.isNew && !draft.isDone;
  return {
    TaskListNum: draft.list ?? null,
    Descript: draft.text,
    DescriptOverride: draft.short,
    ObjectType: draft.about.type,
    KeyNum: draft.about.number,
    PriorityDefNum: draft.priority,
    Category: draft.category,
    TaskStatus: draft.isDone ? "Done" : isByUser || draft.isNew ? "New" : "Viewed",
    IsReadOnly: draft.isReadOnly,
    IsRepeating: isRepeating,
    DateTask: draft.date,
    DateType: draft.dateType,
    ...(draft.entry && { DateTimeEntry: draft.entry }),
    ...(draft.isDone && draft.finished && { DateTimeFinished: draft.finished }),
    ...(!usesRepeating && draft.reminding && remindingBody(draft.reminding)),
    ...(notes.length > 0 && { Notes: notes.map(({ text, time }) => ({ Note: text, DateTimeNote: time })) }),
    ...(attachments.length > 0 && {
      Attachments: attachments.map(({ description, document, text }) => ({
        Description: description,
        DocNum: document,
        TextValue: text,
      })),
    }),
    ...(copyTo.length > 0 && { CopyToTaskListNums: [...copyTo] }),
    ...(isUnread && { MarkUnread: true }),
  };
}

/** Whom Reply goes to: whoever else wrote last. Null when there is nobody, or the task is in no list. */
export function replyTo(
  { Task, TaskList, Notes }: Pick<Editing, "Task" | "TaskList" | "Notes">,
  me: number,
): number | null {
  if (!TaskList) return null;
  const last = Notes.length > 0 ? Notes.findLast(({ UserNum }) => UserNum !== me)?.UserNum : Task.UserNum;
  return last && last !== me ? last : null;
}
export const noInboxOfTheirs = "No inbox has been set up for this user yet.";

const line = "-".repeat(50);

/** What "Copy" puts on the computer's clipboard: the task with its notes, as text. */
export function copyText(
  { Task, Notes, References }: Pick<Editing, "Task" | "Notes" | "References">,
  about: string,
  nameOf: (user: number | null | undefined) => string,
  timeText: (time: string | null | undefined) => string,
): string {
  const shown = (text = "") => named(text, References).text;
  const number = Task.TaskNum ? `Tasknum #${Task.TaskNum}` : "New task";
  const patient = Task.ObjectType === "Patient" && Task.KeyNum ? ` - Patnum #${Task.KeyNum}` : "";
  const first = [timeText(Task.DateTimeEntry), about, nameOf(Task.UserNum), shown(Task.Descript)]
    .filter(Boolean)
    .join(" - ");
  const note = ({ UserNum, DateTimeNote, Note }: Note) =>
    `\r\n${line}\r\n==${nameOf(UserNum)} - ${timeText(DateTimeNote)} - ${shown(Note)}`;
  return `${number}${patient}\r\n${first}${Notes.map(note).join("")}`;
}

/** An attachment is a text, or a document of the patient; its name is always needed. */
export function attachmentFault({
  description,
  text,
  hasDocument,
}: {
  description: string;
  text: string;
  hasDocument: boolean;
}): string | null {
  if (!description.trim()) return "Description field cannot be empty.";
  return hasDocument || text.trim() ? null : "Text field cannot be empty if no document is linked.";
}

/** Whether a task is still as one has it before one, whatever its version says: a note of one's own may give it another. */
export const isUnchanged = (shown: Task, now: Task): boolean =>
  (Object.keys(shown) as (keyof Task)[]).every(
    (name) => name === "SecDateTEdit" || !(name in now) || JSON.stringify(shown[name]) === JSON.stringify(now[name]),
  );
