// SPDX-License-Identifier: AGPL-3.0-or-later
// The periods that every report with a range of days offers, and the step of a range by its own length (ReportPeriods of the Windows app).
import { addDays, addMonths, type Day, parts, weekday } from "../../ui/dates";

export interface Range {
  from: Day;
  to: Day;
}

const first = (day: Day): Day => addDays(day, 1 - parts(day).day);
/** Whole calendar months from the first day of one. */
const months = (from: Day, count: number): Range => ({ from, to: addDays(addMonths(from, count), -1) });
/** A week begins on Sunday, as in the calendar. */
const week = (day: Day): Range => {
  const from = addDays(day, -weekday(day));
  return { from, to: addDays(from, 6) };
};
const quarter = (day: Day): Day => addMonths(first(day), -((parts(day).month - 1) % 3));
const year = (day: Day): Day => `${day.slice(0, 4)}-01-01`;
const one = (day: Day): Range => ({ from: day, to: day });

/** In the order of the old box. */
export const periods: readonly { name: string; range: (today: Day) => Range }[] = [
  { name: "Today", range: one },
  { name: "Yesterday", range: (today) => one(addDays(today, -1)) },
  { name: "This week", range: week },
  { name: "Last week", range: (today) => week(addDays(today, -7)) },
  { name: "This month", range: (today) => months(first(today), 1) },
  { name: "Last month", range: (today) => months(addMonths(first(today), -1), 1) },
  { name: "This quarter", range: (today) => months(quarter(today), 3) },
  { name: "Last quarter", range: (today) => months(addMonths(quarter(today), -3), 3) },
  { name: "This year", range: (today) => months(year(today), 12) },
  { name: "Last year", range: (today) => months(addMonths(year(today), -12), 12) },
];

export const custom = "Custom";

/** What the range is called today: "Last month", or "Custom". */
export function periodName({ from, to }: Range, today: Day): string {
  const found = periods.find(({ range }) => {
    const its = range(today);
    return its.from === from && its.to === to;
  });
  return found?.name ?? custom;
}

const daysIn = ({ from, to }: Range): number => (Date.parse(to) - Date.parse(from)) / 86_400_000 + 1;

/** So many whole calendar months, or 0. */
function monthsIn({ from, to }: Range): number {
  if (parts(from).day !== 1 || parts(addDays(to, 1)).day !== 1) return 0;
  return (parts(to).year - parts(from).year) * 12 + parts(to).month - parts(from).month + 1;
}

/** The range before or after this one: a month by a month, a quarter by a quarter, anything else by its number of days. */
export function step(range: Range, direction: 1 | -1): Range {
  if (range.to < range.from) return range;
  const count = monthsIn(range);
  if (count > 0) return months(addMonths(range.from, direction * count), count);
  const days = direction * daysIn(range);
  return { from: addDays(range.from, days), to: addDays(range.to, days) };
}

const isDay = (text: string | undefined): text is Day =>
  /^\d{4}-\d\d-\d\d$/.test(text ?? "") && !Number.isNaN(Date.parse(text ?? ""));

/** The range in an address; without one, or with one that makes no sense, nothing. */
export const rangeIn = ({ from, to }: { from?: string | undefined; to?: string | undefined }): Range | undefined =>
  isDay(from) && isDay(to) && from <= to ? { from, to } : undefined;
