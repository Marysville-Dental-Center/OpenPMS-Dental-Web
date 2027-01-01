// SPDX-License-Identifier: AGPL-3.0-or-later
// What a list and a task say in their rows (FillGrid of UserControlTasks.cs, TaskAboutText.cs).
import { defsOf, isPrefOn } from "../../app/lists";
import { nameOf } from "../../app/patient";
import { fromArgb } from "../../ui/colors";
import { type Day, monthName, shortDate } from "../../ui/dates";
import { type ListRow, type Note, type Practice, type Reference, type Tab, type TaskRow, userName } from "./answers";
import { named } from "./names";
import { dayAndTime, dayOf, shortTime } from "./times";

/** From this length on a collapsed row shows only the beginning. */
const longest = 250;

/** The day, week or month that a dated list or task is for. */
function datedFor(day: string | null | undefined, type: string | undefined): string {
  if (!day) return "";
  const on = dayOf(day);
  if (type === "Day") return shortDate(on);
  if (type === "Week") return `Week of ${shortDate(on)}`;
  return type === "Month" ? monthName(on).replace(/ \d+$/, "") : "";
}

export interface ListWords {
  number: number;
  name: string;
  /** The lists that it is in, where the row stands apart from them. */
  above: string;
  dated: string;
  count: number;
  isArchived: boolean;
  isBlocked: boolean;
}

export const listWords = ({ TaskList, Above, NewCount, IsArchived, IsBlocked }: ListRow, tab: Tab): ListWords => ({
  number: TaskList.TaskListNum ?? 0,
  name: TaskList.Descript ?? "",
  above: tab === "User" ? Above.join(" / ") : "",
  dated: ["User", "Main", "Reminders"].includes(tab) ? datedFor(TaskList.DateTL, TaskList.DateType) : "",
  count: NewCount,
  isArchived: IsArchived,
  isBlocked: IsBlocked,
});

export interface NoteWords {
  number: number;
  author: string;
  /** As short as it can be; `exact` has day and time. */
  time: string;
  exact: string;
  text: string;
}

export interface TaskWords {
  number: number;
  text: string;
  /** Whom or what it is about; "" for nothing. */
  about: string;
  /** Where it is, in the tabs that show tasks of many lists. */
  list: string;
  dated: string;
  time: string;
  exact: string;
  /** "" where the text names the writer itself. */
  author: string;
  isDone: boolean;
  done: string;
  isNew: boolean;
  isReadOnly: boolean;
  hasAttachments: boolean;
  priority: string;
  color: string | undefined;
  category: string;
  categoryColor: string | undefined;
  notes: readonly NoteWords[];
  /** All of them, also those that aren't shown here. */
  noteCount: number;
  /** Whether there is more to see than what a collapsed row shows. */
  isLong: boolean;
}

export const noteWords = (
  { TaskNoteNum = 0, UserNum, DateTimeNote, Note = "" }: Note,
  users: Practice["Userods"],
  references: readonly Reference[],
  today: Day,
): NoteWords => ({
  number: TaskNoteNum,
  author: userName(users, UserNum),
  time: shortTime(DateTimeNote, today),
  exact: dayAndTime(DateTimeNote),
  text: named(Note, references, { isShort: true }).text,
});

/** "Demo, Ines 1/12/2027 10:30 AM Crown, call before" */
export function aboutWords({ Task, About }: Pick<TaskRow, "Task" | "About">): string {
  if (!Task.KeyNum || !Task.ObjectType || Task.ObjectType === "None") return "";
  // No name: the person may not know it. Gone: there is none any more.
  const name = About?.LName === undefined ? "" : nameOf({ FName: "", Preferred: "", MiddleI: "", LName: "", ...About });
  if (Task.ObjectType === "Patient") return About?.IsGone ? "(patient deleted)" : name;
  const appointment = About?.Appointment;
  if (!appointment) return "(appointment deleted)";
  const { AptStatus, AptDateTime, ProcDescript, Note } = appointment;
  const time = AptStatus === "UnschedList" ? "Unscheduled" : dayAndTime(AptDateTime);
  return [About.IsGone ? "(patient deleted)" : name, time, ProcDescript, Note].filter(Boolean).join(" ");
}

export function taskWords(
  row: TaskRow,
  tab: Tab,
  { Prefs, Defs, Userods }: Pick<Practice, "Prefs" | "Defs" | "Userods">,
  references: readonly Reference[],
  { today, isOpen }: { today: Day; isOpen: boolean },
): TaskWords {
  const { Task, TaskListDescript, IsUnread, HasAttachments, Notes, NoteCount } = row;
  const { Descript = "", DescriptOverride = "", DateType } = Task;
  const defOf = (category: string, number: number | null | undefined) =>
    defsOf(Defs, category, { withHidden: true }).find(({ DefNum }) => DefNum === number);
  const priority = defOf("TaskPriorities", Task.PriorityDefNum);
  const category = isPrefOn(Prefs, "TaskCategoryShow") ? defOf("TaskCategories", Task.Category) : undefined;
  const full = named(DescriptOverride || Descript, references, { isShort: true }).text;
  // Words of its own stand for the whole task, its notes too.
  const notes = DescriptOverride ? [] : Notes.map((one) => noteWords(one, Userods, references, today));
  const isCut = full.length > longest;
  return {
    number: Task.TaskNum ?? 0,
    text: isCut && !isOpen ? `${full.slice(0, longest)}(...)` : full,
    about: aboutWords(row),
    list: ["New", "Open", "Patient"].includes(tab) ? (TaskListDescript ?? "") : "",
    dated: ["User", "Main", "Reminders"].includes(tab) ? datedFor(Task.DateTask, DateType) : "",
    time: shortTime(Task.DateTimeEntry, today),
    exact: dayAndTime(Task.DateTimeEntry),
    author: Descript.startsWith("==") ? "" : userName(Userods, Task.UserNum),
    isDone: Task.TaskStatus === "Done",
    done: Task.TaskStatus === "Done" ? shortDate(dayOf(Task.DateTimeFinished)) : "",
    isNew:
      Task.TaskStatus !== "Done" && (isPrefOn(Prefs, "TasksNewTrackedByUser") ? IsUnread : Task.TaskStatus === "New"),
    isReadOnly: Task.IsReadOnly === true,
    hasAttachments: HasAttachments,
    // The usual one says nothing.
    priority: priority && priority.ItemValue !== "D" ? priority.ItemName : "",
    color: fromArgb(priority?.ItemColor ?? 0),
    category: category?.ItemName ?? "",
    categoryColor: fromArgb(category?.ItemColor ?? 0),
    notes: isOpen ? notes : notes.slice(-1),
    noteCount: DescriptOverride ? 0 : NoteCount,
    isLong: isCut || (!DescriptOverride && NoteCount > 1) || (notes[0]?.text.length ?? 0) > longest,
  };
}

/** Under a row that is open. Its notes come from the newest back to a limit. */
export const earlierNotes = ({ notes, noteCount }: TaskWords): string =>
  noteCount > notes.length ? `(${noteCount - notes.length} earlier notes: open the task to read them)` : "";

export const shownOf = (shown: number, all: number): string | null =>
  all > shown ? `${shown} of ${all} tasks are shown.` : null;

/** Lists by what was typed: first those whose name begins with it. */
export function findLists<List extends { name: string }>(lists: readonly List[], typed: string): readonly List[] {
  const sought = typed.trim().toLowerCase();
  if (!sought) return lists;
  const fitting = lists.filter(({ name }) => name.toLowerCase().includes(sought));
  const isFirst = ({ name }: List) => name.toLowerCase().startsWith(sought);
  return [...fitting.filter(isFirst), ...fitting.filter((one) => !isFirst(one))];
}
