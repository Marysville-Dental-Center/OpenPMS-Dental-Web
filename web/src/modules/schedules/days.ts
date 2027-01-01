// SPDX-License-Identifier: AGPL-3.0-or-later
// The days of a calendar of weeks, and the days that a copy goes to (FormSchedule, Schedules.GetDateCal). A week begins on Sunday.
import type { Schemas } from "../../api/types";
import { addDays, addMonths, type Day, monthName, weekday } from "../../ui/dates";

export type View = Schemas["ScheduleWeekView"];
export const views: readonly { value: View; text: string }[] = [
  { value: "WorkWeek", text: "Work week" },
  { value: "FullWeek", text: "Whole week" },
  { value: "Weekend", text: "Weekend" },
];

const weekdays = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
export const weekdayName = (day: Day): string => weekdays[weekday(day)] ?? "";
/** "Jan 4" */
export const monthAndDay = (day: Day): string => `${monthName(day).slice(0, 3)} ${Number(day.slice(8))}`;

/** 0 is Sunday. */
const daysOf: Readonly<Record<View, readonly number[]>> = {
  WorkWeek: [1, 2, 3, 4, 5],
  FullWeek: [0, 1, 2, 3, 4, 5, 6],
  Weekend: [0, 6],
};
export const isIn = (view: View, day: Day): boolean => daysOf[view].includes(weekday(day));
export const sundayOf = (day: Day): Day => addDays(day, -weekday(day));

/** Whole weeks, each with the days that the view has: every one that has a day between the two. */
export function weeksOf(from: Day, to: Day, view: View): readonly (readonly Day[])[] {
  const weeks: Day[][] = [];
  for (let sunday = sundayOf(from); sunday <= to; sunday = addDays(sunday, 7)) {
    const days = daysOf[view].map((at) => addDays(sunday, at));
    if (days.some((day) => day >= from && day <= to)) weeks.push(days);
  }
  return weeks;
}

/** The months that are shown: from the first day of one to the last of another. */
export function monthsFrom(day: Day, count: number): { from: Day; to: Day } {
  const from = `${day.slice(0, 7)}-01`;
  return { from, to: addDays(addMonths(from, count), -1) };
}

/** What somebody sees at first who can't change the hours: as many months from this week's Sunday on, so that at the end of a month there is more to come. */
export function monthsAhead(today: Day, count: number): { from: Day; to: Day } {
  const from = sundayOf(today);
  return { from, to: addDays(addMonths(from, count), -1) };
}

/** The week as the API wants it: Monday to Friday, else from Sunday on. Of a weekend these are the Sunday and the Saturday after it. */
export function weekAt(day: Day, view: View): { from: Day; to: Day } {
  const sunday = sundayOf(day);
  return view === "WorkWeek"
    ? { from: addDays(sunday, 1), to: addDays(sunday, 5) }
    : { from: sunday, to: addDays(sunday, 6) };
}

export type Unit = "day" | "week";
/** What the server takes at most. */
export const mostTimes: Readonly<Record<Unit, number>> = { day: 1_250, week: 250 };

/** Where each day goes: the day it comes from, and the day it is copied to. The days that the view leaves out are passed over. */
export function targetsOf(
  unit: Unit,
  source: Day,
  target: Day,
  times: number,
  view: View,
): readonly { from: Day; to: Day }[] {
  const pairs: { from: Day; to: Day }[] = [];
  if (unit === "day") {
    for (let to = target; pairs.length < times; to = addDays(to, 1))
      if (isIn(view, to)) pairs.push({ from: source, to });
    return pairs;
  }
  const [own, first] = [sundayOf(source), sundayOf(target)];
  for (let week = 0; week < times; week++)
    for (const at of daysOf[view]) pairs.push({ from: addDays(own, at), to: addDays(first, week * 7 + at) });
  return pairs;
}
