// SPDX-License-Identifier: AGPL-3.0-or-later
// Cut, Copy and Paste of the tasks area: what goes where, and what the API is told (Paste_Clicked of UserControlTasks.cs, ApptTasks.cs).
// The clipboard is the page's own, not the computer's.
import type { Operations } from "../../api/types";
import { isSame, type Task, type TaskList, type TreeList } from "./answers";
import { dateTypeOf, isDated, type Place } from "./question";

export type Held = { task: Task; etag: string; isCut: boolean } | { list: TaskList; etag: string };

const isOpenForAppointment = ({ ObjectType, KeyNum, TaskStatus }: Task): boolean =>
  ObjectType === "Appointment" && Boolean(KeyNum) && TaskStatus !== "Done";

/** A copy would be a second open task of that appointment, which a practice may not want. */
export const copyFault = (task: Task, allowsMultiple: boolean): string | null =>
  !allowsMultiple && isOpenForAppointment(task) ? "Not allowed to copy Tasks with Appointments attached." : null;

/** A list is moved once. A task that was cut can be pasted again, as a copy, unless it is the one open task of an appointment. */
export function afterPaste(held: Held, allowsMultiple: boolean): Held | null {
  if ("list" in held || (held.isCut && copyFault(held.task, allowsMultiple))) return null;
  return { ...held, isCut: false };
}

interface Dates {
  day: string | null;
  type: "None" | "Day" | "Week" | "Month";
}

/** The date that it has there: only at the top of a tab of a day, a week or a month. In somebody's lists it keeps its own. */
function datesAt({ tab, list, day }: Place, before: Dates): Dates {
  if (tab === "Repeating") return { day: null, type: before.type };
  if (isDated(tab)) return list ? { day: null, type: "None" } : { day, type: dateTypeOf(tab) };
  return list ? before : { day: null, type: "None" };
}

export type Pasting =
  | { kind: "nothing" }
  | { kind: "no"; why: string }
  | { kind: "move"; inputs: Omit<Operations["updateTask"], "Answer">; etag: string }
  | { kind: "copy"; inputs: Omit<Operations["copyTask"], "Answer"> }
  | { kind: "moveList"; inputs: Omit<Operations["moveTaskList"], "Answer">; etag: string };

export function pasteAt(held: Held, place: Place): Pasting {
  const { tab, list } = place;
  const IsRepeating = tab === "Repeating";
  if ("list" in held) {
    const { TaskListNum = 0, Parent = null, DateTL = null, DateType = "None" } = held.list;
    if (tab === "User" && !list)
      return {
        kind: "no",
        why: "Not allowed to paste directly to the trunk of this tab. Try using the subscription feature instead.",
      };
    if (TaskListNum === list)
      return {
        kind: "no",
        why: "Cannot cut and paste a task list into itself. Please move it into a different task list.",
      };
    const dates = datesAt(place, { day: DateTL, type: DateType });
    return {
      kind: "moveList",
      etag: held.etag,
      inputs: {
        Path: { TaskListNum },
        Body: {
          Parent: list,
          FromParent: Parent || null,
          DateTL: dates.day,
          DateType: dates.type,
          IsRepeating,
          ClearDates: !["User", "Main", "Reminders"].includes(tab),
        },
      },
    };
  }
  const { TaskNum = 0, TaskListNum = null, DateTask = null, DateType = "None" } = held.task;
  if (tab === "User" && !list)
    return {
      kind: "no",
      why: "Tasks may not be pasted directly to the trunk of this tab. Try pasting within a list instead.",
    };
  if (held.isCut && isSame(TaskListNum, list)) return { kind: "nothing" };
  const dates = datesAt(place, { day: DateTask, type: DateType });
  const Body = { TaskListNum: list, DateTask: dates.day, DateType: dates.type, IsRepeating };
  return held.isCut
    ? { kind: "move", etag: held.etag, inputs: { Path: { TaskNum }, Body: { ...Body, Reason: "Cut" } } }
    : { kind: "copy", inputs: { Path: { TaskNum }, Body } };
}

/** The list itself and all that are in it, however deep. Lists that are each other's parent come once. */
export function treeOf(lists: readonly TreeList[], number: number): readonly TreeList[] {
  const found = new Set<TreeList>(lists.filter(({ TaskListNum }) => TaskListNum === number));
  for (const one of found) for (const child of lists) if (child.Parent === one.TaskListNum) found.add(child);
  return [...found];
}

/** Whether to ask first: with a filter on, one moves also tasks that one doesn't see. */
export function asksForFilters(
  lists: readonly TreeList[],
  moved: number,
  target: number | null,
  { isPracticeFiltering, isFiltered }: { isPracticeFiltering: boolean; isFiltered: boolean },
): boolean {
  const tree = treeOf(lists, moved);
  // Into a list of its own only the list itself goes, and what is in it stays.
  if (!isPracticeFiltering || tree.some(({ TaskListNum }) => TaskListNum === target)) return false;
  return isFiltered || tree.some(({ GlobalTaskFilterType }) => GlobalTaskFilterType !== "None");
}

export const filtersQuestion =
  "Task filters are turned on in this task list or one of its sub lists. Pasting will cause filtered tasks to move as well. Affects all users. Continue?";
