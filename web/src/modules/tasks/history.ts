// SPDX-License-Identifier: AGPL-3.0-or-later
// What was changed in a task, and by whom (TaskHists.GetChangesDescription, FormTaskHist.cs). Each version is compared with the next one,
// the last with the task as it is.
import { defsOf } from "../../app/lists";
import { type Editing, isSame, type Practice, type Reference, type Version } from "./answers";
import { named } from "./names";
import { dayAndTime } from "./times";

export interface HistoryRow {
  number: number;
  created: string;
  changed: string;
  user: string;
  changes: readonly string[];
}

/** The API puts these words in place of the description when a task is cut or copied. */
const isMoved = (text: string) => /^This task was (cut from task list|copied from task) /.test(text);

interface Names {
  practice: Pick<Practice, "Defs" | "Userods">;
  listName: (number: number | null | undefined) => string;
}

const userOf = ({ Userods }: Names["practice"], number: number | null | undefined): string =>
  Userods.find(({ UserNum }) => UserNum === number)?.UserName ?? `INVALID (${number ?? 0})`;

const priorityOf = ({ Defs }: Names["practice"], number: number | null | undefined): string =>
  number
    ? (defsOf(Defs, "TaskPriorities", { withHidden: true }).find(({ DefNum }) => DefNum === number)?.ItemName ??
      "(DELETED)")
    : "none";

function changesBetween(before: Version, after: Version, { practice, listName }: Names): readonly string[] {
  const [was = "", is = ""] = [before.Descript, after.Descript];
  if (isMoved(was)) return [was];
  if (!before.DateTimeEntry) return ["New task."];
  const fromTo = (what: string, one: string, other: string) => `${what} changed from ${one} to ${other}.`;
  const time = (text: string | null | undefined) => dayAndTime(text) || "none";
  return [
    !isSame(before.TaskListNum, after.TaskListNum) &&
      fromTo("Task list", listName(before.TaskListNum), listName(after.TaskListNum)),
    before.ObjectType !== after.ObjectType &&
      fromTo("Task attachment", before.ObjectType ?? "None", after.ObjectType ?? "None"),
    !isSame(before.KeyNum, after.KeyNum) && "Task account attachment changed.",
    was !== is && !isMoved(is) && "Task description changed.",
    before.TaskStatus !== after.TaskStatus && fromTo("Task status", before.TaskStatus ?? "", after.TaskStatus ?? ""),
    before.DateTimeEntry !== after.DateTimeEntry &&
      fromTo("Task date added", time(before.DateTimeEntry), time(after.DateTimeEntry)),
    !isSame(before.UserNum, after.UserNum) &&
      fromTo("Task author", userOf(practice, before.UserNum), userOf(practice, after.UserNum)),
    (before.DateTimeFinished || null) !== (after.DateTimeFinished || null) &&
      fromTo("Task date finished", time(before.DateTimeFinished), time(after.DateTimeFinished)),
    !isSame(before.PriorityDefNum, after.PriorityDefNum) &&
      fromTo("Task priority", priorityOf(practice, before.PriorityDefNum), priorityOf(practice, after.PriorityDefNum)),
    before.IsNoteChange && "Task notes changed.",
    before.IsReadOnly !== after.IsReadOnly &&
      fromTo("Read only", before.IsReadOnly ? "yes" : "no", after.IsReadOnly ? "yes" : "no"),
  ].filter((one) => typeof one === "string");
}

/** The newest first. A list is named by the answer; one that the person may not see or that is gone by its number. */
export function historyOf(
  { Task, TaskList, History = [], References }: Pick<Editing, "Task" | "TaskList" | "History" | "References">,
  practice: Names["practice"],
): readonly HistoryRow[] {
  const references: readonly Reference[] = References ?? [];
  const listName: Names["listName"] = (number) => {
    if (!number) return "none";
    if (number === TaskList?.TaskListNum) return TaskList.Descript ?? "";
    return named(`task list #${number}`, references).text;
  };
  const versions: readonly Version[] = [...History, Task as Version];
  return History.map((before, index) => {
    const after = versions[index + 1] ?? before;
    return {
      number: before.TaskHistNum ?? index,
      created: dayAndTime(before.DateTimeEntry || after.DateTimeEntry),
      changed: dayAndTime(before.DateTStamp),
      user: userOf(practice, before.UserNumHist || before.UserNum),
      changes: changesBetween(before, after, { practice, listName }).map((one) => named(one, references).text),
    };
  }).reverse();
}
