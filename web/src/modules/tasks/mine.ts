// SPDX-License-Identifier: AGPL-3.0-or-later
// The tasks that are the person's own: how many are new, and which of them come up over the page (FormOpenDentalTasks.cs,
// TaskReminderCatchUp.cs).
import type { Operations } from "../../api/types";
import type { MyTask } from "./answers";
import { isAfter, isReminder } from "./reminder";

interface Here {
  me: number;
  usesRepeating: boolean;
  /** The practice's time. */
  now: string;
}

const isFuture = ({ Task }: MyTask, now: string) => isAfter(Task.DateTimeEntry, now);

/** The number beside Tasks: what is new. Reminders aren't counted there, and nothing of an archived list. */
export const newCount = (items: readonly MyTask[], { usesRepeating, now }: Omit<Here, "me">): number =>
  items.filter(
    (one) =>
      one.IsNew &&
      !one.IsListArchived &&
      !isReminder(one.Task, usesRepeating) &&
      !(usesRepeating && isFuture(one, now)),
  ).length;

/** What is shown after the server has said that a task is to come up: not one's own words, and no reminder before its time. */
export const comingUp = (items: readonly MyTask[], { me, usesRepeating, now }: Here): readonly MyTask[] =>
  items.filter((one) => {
    if (isReminder(one.Task, usesRepeating)) return !isFuture(one, now);
    return (one.LastNoteUserNum ?? one.Task.UserNum) !== me;
  });

/** One's tasks, as the clinic one works in has them; the headquarters has all. */
export const mineAsked = (clinic: number | undefined): Omit<Operations["getMyTasks"], "Answer"> =>
  clinic ? { Query: { ClinicNum: clinic } } : {};

/** What stands beside the appointment book: reminders up to the end of that day, also those that are overdue; the oldest first. */
export const remindersUntil = (
  items: readonly MyTask[],
  { usesRepeating, day }: { usesRepeating: boolean; day: string },
): readonly MyTask[] =>
  items
    .filter((one) => isReminder(one.Task, usesRepeating) && !one.IsListArchived)
    .filter(({ Task }) => (Task.DateTimeEntry ?? "").slice(0, 10) <= day)
    .toSorted((one, other) => Date.parse(one.Task.DateTimeEntry ?? "") - Date.parse(other.Task.DateTimeEntry ?? ""));

/** Of a blocked list nothing is seen; who wants it still hears it. */
export const isSeen = ({ IsListBlocked }: MyTask): boolean => !IsListBlocked;
export const isHeard = ({ IsListBlocked }: MyTask, blockedMakesSound: boolean): boolean =>
  !IsListBlocked || blockedMakesSound;

/** So long after its time a reminder still comes up as on time. Later, when the computer slept, only if it is still new. */
const onTime = 2 * 60_000;

/** Reminders come up by the clock, without the server: each once for each time that it is due. */
export class DueReminders {
  #since: string | null = null;
  readonly #shown = new Set<string>();

  take(items: readonly MyTask[], now: string): readonly MyTask[] {
    const since = this.#since;
    const isFirst = since === null || isAfter(since, now);
    this.#since = now;
    return items
      .filter((one) => {
        const time = one.Task.DateTimeEntry;
        const key = `${one.Task.TaskNum} ${time}`;
        if (!isReminder(one.Task, false) || one.IsListArchived || isFuture(one, now) || this.#shown.has(key))
          return false;
        const isJustDue = !isFirst && isAfter(time, since) && Date.parse(now) - Date.parse(time ?? "") <= onTime;
        // On coming in: all that is due and still new.
        if (!isJustDue && !one.IsNew) return false;
        this.#shown.add(key);
        return true;
      })
      .sort((one, other) => Date.parse(one.Task.DateTimeEntry ?? "") - Date.parse(other.Task.DateTimeEntry ?? ""));
  }
}
