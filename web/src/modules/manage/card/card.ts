// SPDX-License-Identifier: AGPL-3.0-or-later
// A time card in rows (FormTimeCard.FillMain). The hours of a day, of the period and of the week before come from the API; what stands below
// "Week" is the sum of its days.
import type { Schemas } from "../../../api/types";
import { addDays, type Day, shortDate, timeText, weekday } from "../../../ui/dates";
import { timeFrom } from "../../../ui/times";
import { notEntered, secondsOf } from "./hours";

export type Card = Schemas["ClockEventTimecard"];
export type EventRow = Card["ClockEvents"][number];
export type AdjustRow = Card["TimeAdjusts"][number];

/** Hours in a cell. `isByHand`: staff entered them, in place of what was worked out. */
export interface Cell {
  seconds: number;
  isByHand: boolean;
}
export interface Row {
  key: string;
  event?: EventRow;
  adjust?: AdjustRow;
  day: Day;
  /** The first row of its day, where the date stands. */
  isFirst: boolean;
  /** What counts for the day, in its last row. */
  dayHours: number | null;
  /** In the last row of a week. */
  weekHours: number | null;
  total: number | null;
  adjustment: Cell | null;
  rate2: Cell | null;
  rate3: Cell | null;
  pto: number | null;
  overtime: Cell | null;
  leave: number | null;
}

export const dayIn = (time: string | null | undefined): Day => time?.slice(0, 10) ?? "";
/** The length of a span in seconds. Both times have their offset, so an hour more or less in a night of the year is right. */
export const lengthOf = (one: EventRow): number | null =>
  one.TimeDisplayed1 && one.TimeDisplayed2
    ? Math.round((Date.parse(one.TimeDisplayed2) - Date.parse(one.TimeDisplayed1)) / 1000)
    : null;

/** The first day of the week that a day is in; 0 is Sunday (preference TimeCardOvertimeFirstDayOfWeek). */
export const weekOf = (day: Day, first: number): Day => addDays(day, -((weekday(day) - first + 7) % 7));

const byHand = (hand: string | undefined, auto: string | undefined): Cell =>
  (hand ?? notEntered) === notEntered
    ? { seconds: secondsOf(auto), isByHand: false }
    : { seconds: secondsOf(hand), isByHand: true };
export const adjustmentOf = (one: EventRow): Cell =>
  one.AdjustIsOverridden
    ? { seconds: secondsOf(one.Adjust), isByHand: true }
    : { seconds: secondsOf(one.AdjustAuto), isByHand: false };
export const overtimeOf = (one: EventRow): Cell => byHand(one.OTimeHours, one.OTimeAuto);
export const rate2Of = (one: EventRow): Cell => byHand(one.Rate2Hours, one.Rate2Auto);
export const rate3Of = (one: EventRow): Cell => byHand(one.Rate3Hours, one.Rate3Auto);

const isBreak = (one: EventRow) => one.ClockStatus === "Break";

/** The rows by their first time; of breaks only the breaks, without adjustments. */
export function rowsOf(card: Card, { isBreaks, firstDay }: { isBreaks: boolean; firstDay: number }): readonly Row[] {
  const plain = { isFirst: false, dayHours: null, weekHours: null };
  const events: Row[] = card.ClockEvents.filter((one) => isBreak(one) === isBreaks).map((event) => ({
    ...plain,
    key: `event ${event.ClockEventNum}`,
    event,
    day: dayIn(event.TimeDisplayed1),
    total: lengthOf(event),
    adjustment: adjustmentOf(event),
    rate2: rate2Of(event),
    rate3: rate3Of(event),
    pto: null,
    overtime: overtimeOf(event),
    leave: null,
  }));
  const adjusts: Row[] = (isBreaks ? [] : card.TimeAdjusts).map((adjust) => {
    const hours = secondsOf(adjust.RegHours);
    const isHours = !adjust.IsUnpaidProtectedLeave && !adjust.PtoDefNum;
    return {
      ...plain,
      key: `adjust ${adjust.TimeAdjustNum}`,
      adjust,
      day: dayIn(adjust.TimeEntry),
      total: null,
      adjustment: isHours ? { seconds: hours, isByHand: false } : null,
      rate2: null,
      rate3: null,
      pto: secondsOf(adjust.PtoHours),
      overtime: { seconds: secondsOf(adjust.OTimeHours), isByHand: false },
      leave: adjust.IsUnpaidProtectedLeave ? hours : null,
    };
  });
  const at = (row: Row) => Date.parse(row.event?.TimeDisplayed1 ?? row.adjust?.TimeEntry ?? "");
  const rows = [...events, ...adjusts].sort((one, other) => at(one) - at(other));

  const ofDay = new Map(card.Days.map((one) => [one.Date, secondsOf(one.Regular)]));
  // What was worked in the week before the period counts only while that week is shown.
  const firstWeek = weekOf(card.DateStart, firstDay);
  const week = new Map<Day, number>();
  const hasBefore = rows[0] !== undefined && weekOf(rows[0].day, firstDay) === firstWeek;
  if (hasBefore) week.set(firstWeek, secondsOf(card.WeekBefore));
  return rows.map((row, index) => {
    const isLast = rows[index + 1]?.day !== row.day;
    const monday = weekOf(row.day, firstDay);
    const next = rows[index + 1];
    const dayHours = isBreaks ? breaksOf(rows, row.day) : (ofDay.get(row.day) ?? 0);
    if (isLast) week.set(monday, (week.get(monday) ?? 0) + dayHours);
    const isLastOfWeek = !next || weekOf(next.day, firstDay) !== monday;
    return {
      ...row,
      isFirst: rows[index - 1]?.day !== row.day,
      dayHours: isLast ? dayHours : null,
      weekHours: isLastOfWeek && !isBreaks ? (week.get(monday) ?? 0) : null,
    };
  });
}

const breaksOf = (rows: readonly Row[], day: Day): number =>
  rows
    .filter((row) => row.day === day)
    .reduce((sum, row) => sum + (row.total ?? 0) + (row.adjustment?.seconds ?? 0), 0);

export interface Totals {
  total: number;
  adjustment: number;
  rate2: number;
  rate3: number;
  pto: number;
  overtime: number;
  leave: number;
  day: number;
}

/** Totals for Period: the API's. Of breaks it has the length; what is taken off them stands in their rows. */
export function totalsOf(card: Card, rows: readonly Row[], isBreaks: boolean): Totals {
  const { Totals: all } = card;
  if (isBreaks) {
    const taken = rows.reduce((sum, row) => sum + (row.adjustment?.seconds ?? 0), 0);
    const total = secondsOf(all.Breaks);
    return { total, adjustment: taken, rate2: 0, rate3: 0, pto: 0, overtime: 0, leave: 0, day: total + taken };
  }
  return {
    total: secondsOf(all.Worked),
    adjustment: secondsOf(all.Adjust),
    rate2: secondsOf(all.Rate2),
    rate3: secondsOf(all.Rate3),
    pto: secondsOf(all.Pto),
    overtime: secondsOf(all.Overtime),
    leave: secondsOf(all.ProtectedLeave),
    day: secondsOf(all.Regular),
  };
}

/** "7:52 AM", with seconds where the practice wants them (TimeCardShowSeconds), and with its date where it is a later day than `from`. */
export function momentText(time: string | null | undefined, withSeconds: boolean, from?: string | null): string {
  const minutes = timeFrom(time);
  if (!time || minutes === null) return "";
  const plain = timeText(minutes);
  const text = withSeconds ? plain.replace(" ", `:${time.slice(17, 19)} `) : plain;
  return from && dayIn(time) > dayIn(from) ? `${shortDate(dayIn(time))} ${text}` : text;
}
