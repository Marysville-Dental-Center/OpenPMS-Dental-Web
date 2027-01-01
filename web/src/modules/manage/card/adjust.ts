// SPDX-License-Identifier: AGPL-3.0-or-later
// The fields of Edit Time Adjustment. An adjustment is one of four kinds, and its hours stand in another place for each.
import type { Schemas } from "../../../api/types";
import type { Faults } from "../../../app/form";
import type { DayTime } from "../../../ui/DateTimeField";
import { timeFrom } from "../../../ui/times";
import { type AdjustRow, dayIn } from "./card";
import { type HoursLook, hoursText, readHours, secondsOf, toHms } from "./hours";

export interface Fields {
  at: DayTime;
  hours: string;
  isAuto: boolean;
  /** "the hours will be shifted from regular time to overtime" */
  isOvertime: boolean;
  isLeave: boolean;
  /** A definition of TimeCardAdjTypes; `null`: None. */
  pto: number | null;
  note: string;
}
export type Body = Omit<Schemas["TimeAdjustUpdate"], "EmployeeNum">;

/** The hours that the window shows: overtime, paid time off, or regular ones. */
export function shownSeconds(row: AdjustRow): number {
  const overtime = secondsOf(row.OTimeHours);
  if (overtime !== 0) return overtime;
  return secondsOf(row.PtoDefNum ? row.PtoHours : row.RegHours);
}

const hoursIn = (row: AdjustRow, look: HoursLook): string => hoursText(shownSeconds(row), look) || "0";

export const fieldsOf = (row: AdjustRow, look: HoursLook): Fields => ({
  at: { day: dayIn(row.TimeEntry) || null, minutes: timeFrom(row.TimeEntry) },
  hours: hoursIn(row, look),
  isAuto: row.IsAuto ?? false,
  isOvertime: secondsOf(row.OTimeHours) !== 0,
  isLeave: row.IsUnpaidProtectedLeave ?? false,
  pto: row.PtoDefNum ?? null,
  note: row.Note ?? "",
});

export const newFields = (at: DayTime): Fields => ({
  at,
  hours: "",
  isAuto: false,
  isOvertime: false,
  isLeave: false,
  pto: null,
  note: "",
});

export function faultsOf(mine: Fields): Faults<Fields> {
  const faults: Faults<Fields> = {};
  if (mine.at.day === null || mine.at.minutes === null) faults.at = "Please enter a valid Date/Time.";
  const hours = readHours(mine.hours);
  if (hours === null || hours === undefined) faults.hours = "Please enter valid Hours and Minutes.";
  if ((mine.isOvertime || mine.isLeave) && mine.pto !== null)
    faults.pto =
      "Overtime and Protected Leave Adjustments must have PTO Type set to 'None'. Please select 'None' for PTO Type or uncheck Overtime Adjustment or Protected Leave.";
  return faults;
}

/** What stands above the fields: two things that can't go together. */
export function clashOf(mine: Fields): string | null {
  if (mine.isLeave && mine.isAuto) return "Protected Leave Adjustments cannot be marked as automatically entered.";
  if (mine.isLeave && mine.isOvertime) return "Protected Leave Adjustments cannot be marked as overtime.";
  return null;
}

/** All of it, each kind with its hours in their place. A time whose minute stands as it was isn't sent, and keeps its seconds. */
export function bodyOf(
  mine: Fields,
  stored: AdjustRow | null,
  { look, timeAt }: { look: HoursLook; timeAt: (day: string, minutes: number) => string },
): Body {
  const old = stored && fieldsOf(stored, look);
  const isOld = old !== null && mine.hours === old.hours && stored !== null;
  const seconds = isOld ? shownSeconds(stored) : (readHours(mine.hours) ?? 0);
  const hours = toHms(seconds);
  const none = "00:00:00";
  const isSameTime = old?.at.day === mine.at.day && old?.at.minutes === mine.at.minutes;
  return {
    ...(!isSameTime &&
      mine.at.day !== null &&
      mine.at.minutes !== null && { TimeEntry: timeAt(mine.at.day, mine.at.minutes) }),
    RegHours: mine.isOvertime ? toHms(-seconds) : mine.pto === null ? hours : none,
    OTimeHours: mine.isOvertime ? hours : none,
    PtoHours: !mine.isOvertime && mine.pto !== null ? hours : none,
    PtoDefNum: mine.isOvertime ? null : mine.pto,
    IsUnpaidProtectedLeave: mine.isLeave,
    IsAuto: mine.isAuto,
    Note: mine.note,
  };
}
