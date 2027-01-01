// SPDX-License-Identifier: AGPL-3.0-or-later
// When an item is due and how urgent that is. The API leaves it to its clients, and both programs have to say the same (MaintSchedules.cs,
// MaintWorkCalendar.cs, MaintBoard.cs). `today` is always the practice's.
import type { Schemas } from "../../../api/types";
import { addDays, addMonths, type Day, shortDate, weekday } from "../../../ui/dates";

export type Item = Schemas["MaintItem"];
export type BoardItem = Schemas["MaintBoardItem"];
type Unit = NonNullable<Item["IntervalUnit"]>;
/** When it was done, as the API sums it up. */
export type Done = Pick<BoardItem, "DateLastDone" | "DateCoveredThrough">;

export const dayNames = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;
const bitOf = (day: number): number => 2 ** day;
export const hasDay = (Weekdays: number | undefined, day: number): boolean =>
  Math.floor((Weekdays ?? 0) / bitOf(day)) % 2 === 1;
export const withDay = (Weekdays: number, day: number, is: boolean): number =>
  hasDay(Weekdays, day) === is ? Weekdays : Weekdays + (is ? bitOf(day) : -bitOf(day));

const countOf = ({ IntervalCount }: Item): number => Math.max(1, IntervalCount ?? 1);
/** A month end that the other month lacks becomes that month's last day. */
function addUnits(day: Day, unit: Unit | undefined, count: number): Day {
  if (unit === "Weeks") return addDays(day, count * 7);
  if (unit === "Months") return addMonths(day, count);
  return unit === "Years" ? addMonths(day, count * 12) : addDays(day, count);
}
const daysBetween = (from: Day, to: Day): number => Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);

/** The first day of the schedule on or after this one, for schedules that don't go by when it was last done. Counted from the beginning
 * each time, so the ends of months don't drift. */
export function firstFrom(item: Item, from: Day): Day | null {
  const anchor = item.DateAnchor;
  if (!anchor) return null;
  const day = from < anchor ? anchor : from;
  if (item.ScheduleType === "Weekdays") {
    const next = Array.from({ length: 7 }, (_, count) => addDays(day, count));
    return next.find((one) => hasDay(item.Weekdays, weekday(one))) ?? null;
  }
  const count = countOf(item);
  const at = (times: number) => addUnits(anchor, item.IntervalUnit, times * count);
  const unit = item.IntervalUnit ?? "Days";
  const length = { Days: 1, Weeks: 7, Months: 31, Years: 366 }[unit] * count;
  // At or before the one that is looked for.
  let times = Math.max(0, Math.floor(daysBetween(anchor, day) / length));
  while (at(times) < day) times += 1;
  return at(times);
}
const firstAfter = (item: Item, day: Day) => firstFrom(item, addDays(day, 1));

/** As the schedule alone says it. */
function plainDue(item: Item, { DateLastDone, DateCoveredThrough }: Done): Day | null {
  if (!item.DateAnchor) return null;
  if (item.ScheduleType === "AfterCompletion")
    return DateLastDone ? addUnits(DateLastDone, item.IntervalUnit, countOf(item)) : item.DateAnchor;
  return DateCoveredThrough ? firstAfter(item, DateCoveredThrough) : firstFrom(item, item.DateAnchor);
}

// ---- Work days ---------------------------------------------------------------------------------------------------------------------------

const back = 31;
const ahead = 366;
const mostTried = 1000;

export interface Calendar {
  isWorkDay: (day: Day) => boolean;
  onOrBefore: (day: Day) => Day | null;
  after: (day: Day) => Day | null;
}
/** No holiday; and a day with somebody's schedule, or, before and after all schedules that are entered, one of the chosen weekdays. */
export function calendarOf({
  ScheduledDays,
  Holidays,
  Weekdays,
}: Pick<Schemas["MaintWorkDays"], "ScheduledDays" | "Holidays" | "Weekdays">): Calendar {
  const scheduled = new Set(ScheduledDays);
  const holidays = new Set(Holidays);
  const inOrder = [...ScheduledDays].sort();
  const [first, last] = [inOrder[0], inOrder.at(-1)];
  const isWorkDay = (day: Day) => {
    if (holidays.has(day)) return false;
    if (first && last && day >= first && day <= last) return scheduled.has(day);
    return hasDay(Weekdays || 62, weekday(day));
  };
  const search = (day: Day, from: number, to: number, step: 1 | -1) => {
    for (let count = from; count <= to; count += 1) {
      const one = addDays(day, count * step);
      if (isWorkDay(one)) return one;
    }
    return null;
  };
  return {
    isWorkDay,
    onOrBefore: (day) => search(day, 0, back, -1),
    after: (day) => search(day, 1, ahead, 1),
  };
}

/**
 * When it is due, on a work day: the last one on or before the day of the schedule. Days of the week that are no work days are passed over.
 * Where no work day is found, the day stays as the schedule has it.
 */
export function dueDate(item: Item, done: Done, calendar: Calendar): Day | null {
  const due = plainDue(item, done);
  if (!due) return null;
  if (item.ScheduleType === "AfterCompletion") {
    const moved = calendar.onOrBefore(due);
    return moved && (!done.DateLastDone || moved > done.DateLastDone) ? moved : (calendar.after(due) ?? due);
  }
  if (item.ScheduleType === "Weekdays") {
    const limit = addDays(due, ahead);
    for (let one: Day | null = due; one && one <= limit; one = firstAfter(item, one))
      if (calendar.isWorkDay(one)) return one;
    return due;
  }
  let one: Day | null = due;
  for (let tried = 0; tried < mostTried && one; tried += 1) {
    const moved = calendar.onOrBefore(one);
    if (!moved) return one;
    // A day of the schedule whose work day is covered already is passed over, or the same work would be due twice.
    if (!done.DateCoveredThrough || moved > done.DateCoveredThrough) return moved;
    one = firstAfter(item, one);
  }
  return due;
}

/** "(moved from Sat 12/12/2026)", below the schedule. */
export function movedText(item: Item, done: Done, due: Day, calendar: Calendar): string {
  if (!calendar.isWorkDay(due)) return "(no work day found)";
  const plain = plainDue(item, done);
  if (!plain || plain === due) return "";
  const days = daysBetween(due, plain);
  const isMoved = days > 0 ? days <= back : item.ScheduleType === "AfterCompletion" && -days <= ahead;
  return isMoved ? `(moved from ${dayNames[weekday(plain)]} ${shortDate(plain)})` : "";
}

// ---- How urgent --------------------------------------------------------------------------------------------------------------------------

export type Status = "Overdue" | "Due soon" | "Upcoming" | "No schedule" | "Hidden";
const order: readonly Status[] = ["Overdue", "Due soon", "Upcoming", "No schedule", "Hidden"];

export function statusOf({ IsHidden, LeadDays }: Item, due: Day | null, today: Day): Status {
  if (IsHidden) return "Hidden";
  if (!due) return "No schedule";
  if (due < today) return "Overdue";
  return due <= addDays(today, Math.max(0, LeadDays ?? 0)) ? "Due soon" : "Upcoming";
}

export function daysText(due: Day | null, today: Day): string {
  if (!due) return "";
  const days = daysBetween(today, due);
  if (days < 0) return `${-days} overdue`;
  if (days === 0) return "Today";
  return days === 1 ? "Tomorrow" : `in ${days}`;
}

const unitText = (unit: Unit | undefined, count: number): string => {
  const plural = (unit ?? "Days").toLowerCase();
  return count === 1 ? plural.slice(0, -1) : plural;
};
export function scheduleText(item: Item): string {
  const count = item.IntervalCount ?? 1;
  const unit = unitText(item.IntervalUnit, count);
  if (item.ScheduleType === "Weekdays") return dayNames.filter((_, day) => hasDay(item.Weekdays, day)).join(", ");
  if (item.ScheduleType === "AfterCompletion") return `${count} ${unit} after last done`;
  const from = item.DateAnchor ? ` from ${shortDate(item.DateAnchor)}` : "";
  return `Every ${count === 1 ? "" : `${count} `}${unit}${from}`;
}

// ---- The board ---------------------------------------------------------------------------------------------------------------------------

export interface Row {
  key: number;
  item: Item;
  done: Done;
  last: Schemas["MaintRecord"] | null;
  due: Day | null;
  status: Status;
  days: string;
  schedule: string;
}

/** What is overdue first, the oldest first; then what is due soon, what comes, what has no day, and what is hidden. */
export function rowsOf(items: readonly BoardItem[], calendar: Calendar, today: Day): readonly Row[] {
  const rows = items.map(({ Item: item, DateLastDone, DateCoveredThrough, LastRecord }): Row => {
    const done = { DateLastDone, DateCoveredThrough };
    const due = dueDate(item, done, calendar);
    const isLost = due !== null && !item.IsHidden && !calendar.isWorkDay(due);
    return {
      key: item.MaintItemNum ?? 0,
      item,
      done,
      last: LastRecord,
      due,
      status: statusOf(item, due, today),
      days: item.IsHidden ? "" : daysText(due, today),
      schedule: `${scheduleText(item)}${isLost ? " (no work day found)" : ""}`,
    };
  });
  const byDue = ({ due }: Row, other: Row) => (due ?? "9").localeCompare(other.due ?? "9");
  return rows.sort(
    (one, other) =>
      order.indexOf(one.status) - order.indexOf(other.status) ||
      byDue(one, other) ||
      (one.item.ItemName ?? "").localeCompare(other.item.ItemName ?? "") ||
      one.key - other.key,
  );
}

/** "U12", "G3", "none", or everybody's. */
export type Assignee = string;
export const assigneeOf = ({ UserNumAssigned, UserGroupNumAssigned }: Item): Assignee => {
  if (UserNumAssigned) return `U${UserNumAssigned}`;
  return UserGroupNumAssigned ? `G${UserGroupNumAssigned}` : "none";
};
export const isMine = (item: Item, me: { UserNum: number; groups: readonly number[] }): boolean =>
  item.UserNumAssigned
    ? item.UserNumAssigned === me.UserNum
    : Boolean(item.UserGroupNumAssigned && me.groups.includes(item.UserGroupNumAssigned));
