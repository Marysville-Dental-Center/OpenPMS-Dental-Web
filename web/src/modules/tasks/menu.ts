// SPDX-License-Identifier: AGPL-3.0-or-later
// What can be done with the row that was clicked, and why not (SetMenusEnabled of UserControlTasks.cs, IsFinishAllowed and
// IsAuthorizedOrOwner of Tasks.cs). The API decides; this saves a vain try.
import type { Rights } from "../../app/rights";
import type { Blocked } from "../../ui/Button";
import { isSame, type ListRow, type Tab, type Task, type TaskRow } from "./answers";
import type { Held } from "./paste";
import { isAfter, isReminder } from "./reminder";

export interface Me {
  UserNum: number;
  /** The list that is this person's inbox; null without one. */
  inbox: number | null;
}

/** A read-only task is changed only by who may, or by its author as long as nobody has answered. */
export const mayChange = ({ Task, Notes }: Pick<TaskRow, "Task" | "Notes">, me: Me, mayReadOnly: boolean): boolean =>
  !Task.IsReadOnly ||
  mayReadOnly ||
  (Task.UserNum === me.UserNum &&
    isSame(Task.TaskListNum, me.inbox) &&
    Notes.every(({ UserNum }) => UserNum === me.UserNum));

export const isInInbox = ({ TaskListNum }: Task, me: Me): boolean => me.inbox !== null && TaskListNum === me.inbox;

/** Done is more than a change: also its author, and whoever has it in the inbox. */
export const mayFinish = (task: Task, me: Me, mayReadOnly: boolean): boolean =>
  !task.IsReadOnly || mayReadOnly || task.UserNum === me.UserNum || isInInbox(task, me);

const readOnly: Blocked = { why: "This task is read only." };
const onlyIn = (names: string): Blocked => ({ why: `This works under ${names}.` });
const free: Blocked = {};

export interface Situation {
  tab: Tab;
  /** The open list, if one is. */
  list: number | null;
  me: Me;
  missing: Rights["missing"];
  may: Rights["may"];
  held: Held | null;
}

/** New, Open Tasks and Patient Tasks gather tasks from everywhere: nothing is moved or deleted there. */
const isGathered = (tab: Tab) => ["New", "Open", "Patient"].includes(tab);
const gathered: Blocked = { why: "Open the task's list first. This tab gathers tasks of many lists." };

export function pasteBlocked({ tab, list, held }: Pick<Situation, "tab" | "list" | "held">): Blocked {
  if (isGathered(tab)) return gathered;
  if (!held) return { why: "Nothing is copied." };
  if (tab === "User" && !list) return { why: "Open one of your lists first, or use Subscribe." };
  return free;
}

export type TaskAction =
  | "done"
  | "edit"
  | "priority"
  | "cut"
  | "copy"
  | "paste"
  | "delete"
  | "toMe"
  | "toMeAndGo"
  | "go"
  | "read"
  | "attachment";

export function taskMenu(row: TaskRow, hasPriorities: boolean, here: Situation): Record<TaskAction, Blocked> {
  const { Task, Attachments } = row;
  const { me } = here;
  const mayReadOnly = here.may("EditReadOnlyTasks");
  const isMine = mayChange(row, me, mayReadOnly) || isInInbox(Task, me);
  const toMe = me.inbox === null ? { why: "You do not have an inbox." } : isMine ? free : readOnly;
  const changed = Task.IsReadOnly ? readOnly : free;
  return {
    done: mayFinish(Task, me, mayReadOnly) ? free : readOnly,
    edit: free,
    priority: hasPriorities ? changed : { why: "There are no task priorities in Setup, Definitions." },
    cut: isGathered(here.tab) ? gathered : changed,
    copy: free,
    paste: pasteBlocked(here),
    delete: isGathered(here.tab) ? gathered : Task.IsReadOnly ? readOnly : here.missing("TaskDelete"),
    toMe,
    toMeAndGo: Task.ObjectType === "Patient" ? toMe : { why: "This task is about no patient." },
    go: Task.ObjectType && Task.ObjectType !== "None" ? free : { why: "This task is about no patient." },
    read: free,
    attachment: Attachments.length > 0 ? free : { why: "This task has none." },
  };
}

export type ListAction = "edit" | "cut" | "paste" | "delete" | "subscribe" | "unsubscribe" | "archive" | "unarchive";

export function listMenu({ TaskList }: Pick<ListRow, "TaskList">, here: Situation): Record<ListAction, Blocked> {
  const { tab } = here;
  const isArchived = TaskList.TaskListStatus === "Archived";
  return {
    edit: free,
    cut: free,
    paste: pasteBlocked(here),
    delete: free,
    subscribe: tab === "Main" || tab === "Reminders" ? free : onlyIn("Main and Reminders"),
    unsubscribe: tab === "User" ? free : onlyIn("For me"),
    archive: isArchived ? { why: "This list is archived." } : tab === "Main" ? free : onlyIn("Main"),
    unarchive: !isArchived
      ? { why: "This list isn't archived." }
      : ["User", "Main", "Reminders"].includes(tab)
        ? free
        : onlyIn("For me, Main and Reminders"),
  };
}

/** For "+ Add Task List". */
export function addListBlocked({ tab, list, missing }: Pick<Situation, "tab" | "list" | "missing">): Blocked {
  if (tab === "User" && !list)
    return {
      why: "Not allowed to add a task list to the trunk of the user tab. Either use the subscription feature, or add it to a child list.",
    };
  if (tab === "New") return { why: "Not allowed to add items to the 'New' tab." };
  if (tab === "Open") return { why: "Not allowed to add a task list to the 'Open Tasks' tab." };
  if (tab === "Patient") return { why: "Not allowed to add a task list to the 'Patient Tasks' tab." };
  if (["Day", "Week", "Month"].includes(tab)) return { why: repeatingOnly("task list") };
  return missing("TaskListCreate");
}

const repeatingOnly = (what: string) =>
  `Not allowed to add a repeating ${what} here. Changes to repeating ${what}s can only be made in the Repeating (setup) tab.`;

/** For "+ Add Task". */
export const addTaskBlocked = (tab: Tab): Blocked =>
  ["Day", "Week", "Month"].includes(tab) ? { why: repeatingOnly("task") } : free;

/** Why a task can't be marked as read here, or null. The API says the rest: a reminder that is due later stays new. */
export function markReadFault(
  { Task, IsUnread }: Pick<TaskRow, "Task" | "IsUnread">,
  {
    tab,
    inboxUserNum,
    me,
    isByUser,
    now,
  }: {
    tab: Tab;
    /** Whose inbox the open list is, or is below. */
    inboxUserNum: number | null;
    me: Me;
    isByUser: boolean;
    now: string;
  },
): string | null {
  if (!isByUser) return null;
  if (isReminder(Task, false) && IsUnread && isAfter(Task.DateTimeEntry, now))
    return "Not allowed to mark future Reminders as read.";
  if (tab === "New" || (tab === "Patient" && IsUnread)) return null;
  return inboxUserNum && inboxUserNum !== me.UserNum ? "Not allowed to mark off tasks in someone else's inbox." : null;
}
