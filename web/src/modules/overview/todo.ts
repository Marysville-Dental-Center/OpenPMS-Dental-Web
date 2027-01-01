// SPDX-License-Identifier: AGPL-3.0-or-later
// The card To do: the forms that are due, by the API's rules, and the open tasks about the patient.
import { type Day, shortDate } from "../../ui/dates";
import type { FormsDue, Task } from "./answers";
import type { Lists } from "./lists";
import { dayWords, firstLine, joined, momentOf, timeWords, type Zone } from "./words";

export interface FormToDo {
  EFormDefNum: number;
  /** One that was begun and can be gone on with. */
  OpenFormNum: number | null;
  title: string;
  about: string;
}

const blocked: Readonly<Record<string, string>> = {
  guardian_required: "a guardian must sign",
  staff_required: "only with staff present",
};

export const formsToDo = ({ Items }: FormsDue, zone: Zone): readonly FormToDo[] =>
  Items.filter(({ IsDue }) => IsDue).map((one) => {
    const last = momentOf(one.LastCompleted, zone);
    return {
      EFormDefNum: one.EFormDefNum,
      OpenFormNum: one.OpenFormNum ?? null,
      title: one.Description,
      about: joined(
        one.OpenFormNum ? "Begun, not finished" : last ? `The last one is of ${shortDate(last.day)}` : "Not filled yet",
        one.RequiredBeforeVisit && "before the visit",
        one.Blocked && blocked[one.Blocked],
      ),
    };
  });

export interface TaskToDo {
  TaskNum: number;
  title: string;
  /** "Task from R. Muster, 8:52 AM" */
  about: string;
  /** A reminder for a day to come. */
  isLater: boolean;
}

/** The oldest first, as in the lists of tasks; reminders whose day has not come at the end. */
export function tasksToDo(tasks: readonly Task[], lists: Lists, today: Day, zone: Zone): readonly TaskToDo[] {
  return tasks
    .filter(({ TaskStatus }) => TaskStatus !== "Done")
    .map((one) => {
      const at = momentOf(one.DateTimeEntry, zone);
      const isLater = at !== null && at.day > today;
      const user = lists.user(one.UserNum);
      const time = at && (at.day === today && at.minutes !== null ? timeWords(at.minutes) : dayWords(at.day, today));
      const from = [user && `from ${user}`, !isLater && time].filter(Boolean).join(", ");
      return {
        at: one.DateTimeEntry ?? "",
        shown: {
          TaskNum: one.TaskNum ?? 0,
          title: one.DescriptOverride || firstLine(one.Descript),
          about: joined(`Task ${from}`.trim(), isLater && `reminder for ${time}`),
          isLater,
        },
      };
    })
    .sort((one, other) =>
      one.shown.isLater === other.shown.isLater
        ? one.at.localeCompare(other.at) || one.shown.TaskNum - other.shown.TaskNum
        : Number(one.shown.isLater) - Number(other.shown.isLater),
    )
    .map(({ shown }) => shown);
}
