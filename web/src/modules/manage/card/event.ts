// SPDX-License-Identifier: AGPL-3.0-or-later
// The fields of Edit Clock Event: what they begin with, what is wrong with them, and what of them is sent.
import type { Operations } from "../../../api/types";
import type { Faults } from "../../../app/form";
import type { DayTime } from "../../../ui/DateTimeField";
import type { Day } from "../../../ui/dates";
import { timeFrom } from "../../../ui/times";
import type { Out } from "../clock/standing";
import { adjustmentOf, dayIn, type EventRow, overtimeOf, rate2Of, rate3Of } from "./card";
import { type HoursLook, hoursText, notEntered, readHours, secondsOf, toHms, typedOr } from "./hours";

export interface Fields {
  first: DayTime;
  second: DayTime;
  /** The second time was taken away with its button, and not by emptying the field. */
  isCleared: boolean;
  status: Out;
  /** As typed. Empty: nothing by hand, what is worked out counts. */
  adjust: string;
  overtime: string;
  rate2: string;
  rate3: string;
  clinic: number | null;
  note: string;
}
export type Changes = Omit<Operations["updateClockEvent"]["Body"], "Answers">;

const momentOf = (time: string | null | undefined): DayTime => ({ day: dayIn(time) || null, minutes: timeFrom(time) });
const shown = ({ seconds, isByHand }: { seconds: number; isByHand: boolean }, look: HoursLook): string =>
  !isByHand ? "" : seconds === 0 ? "0" : hoursText(seconds, look);

export const fieldsOf = (event: EventRow, look: HoursLook): Fields => ({
  first: momentOf(event.TimeDisplayed1),
  second: momentOf(event.TimeDisplayed2),
  isCleared: false,
  status: event.ClockStatus ?? "Home",
  adjust: shown(adjustmentOf(event), look),
  overtime: shown(overtimeOf(event), look),
  rate2: shown(rate2Of(event), look),
  rate3: shown(rate3Of(event), look),
  clinic: event.ClinicNum ?? 0,
  note: event.Note ?? "",
});

const isEmpty = ({ day, minutes }: DayTime) => day === null && minutes === null;
const isWhole = ({ day, minutes }: DayTime) => day !== null && minutes !== null;
const isSame = (one: DayTime, other: DayTime) => one.day === other.day && one.minutes === other.minutes;
const isAfter = (one: DayTime, other: DayTime) =>
  (one.day ?? "") > (other.day ?? "") || (one.day === other.day && (one.minutes ?? 0) > (other.minutes ?? 0));

/** What is plainly wrong, so that one needn't wait for the server. It checks these and all else. */
export function faultsOf(
  mine: Fields,
  { isBreak, today, entered2 }: { isBreak: boolean; today: Day; entered2: string | null },
): Faults<Fields> {
  const [first, second] = isBreak ? ["clock-out", "clock-in"] : ["clock-in", "clock-out"];
  const faults: Faults<Fields> = {};
  if (!isWhole(mine.first)) faults.first = `Please enter a valid ${first} date and time.`;
  else if ((mine.first.day ?? "") > today)
    faults.first = `${isBreak ? "Clock-out" : "Clock-in"} date cannot be a future date.`;
  if (isEmpty(mine.second)) {
    if (entered2 && !mine.isCleared)
      faults.second = "A date and time must be entered in the second box, or use the Clear button.";
  } else if (!isWhole(mine.second)) faults.second = `Please enter a valid ${second} date and time.`;
  else if (isWhole(mine.first) && isAfter(mine.first, mine.second))
    faults.second = isBreak
      ? "Break end time cannot be earlier than break start time."
      : "Clock out time cannot be earlier than clock in time.";
  if (isBreak || mine.status === "Break") return faults;

  const adjust = readHours(mine.adjust);
  const overtime = readHours(mine.overtime);
  if (adjust === undefined) faults.adjust = "Please enter a valid adjustment amount.";
  if (overtime === undefined) faults.overtime = "Please enter a valid overtime amount.";
  else if ((overtime ?? 0) < 0) faults.overtime = "Overtime must be positive.";
  if (isEmpty(mine.second)) {
    if (mine.adjust.trim()) faults.adjust = "Cannot enter overtime or adjustments while clocked in.";
    if (mine.overtime.trim()) faults.overtime = "Cannot enter overtime or adjustments while clocked in.";
  }
  for (const [field, name] of [
    ["rate2", "Rate 2"],
    ["rate3", "Rate 3"],
  ] as const) {
    const hours = readHours(mine[field]);
    if (hours === undefined || (hours ?? 0) < 0) faults[field] = `Please enter valid ${name} hours.`;
  }
  return faults;
}

type TimeAt = (day: Day, minutes: number) => string;

/** Only what is different goes out. A time whose minute stands as it was keeps its seconds. */
export function changesFor(
  stored: EventRow,
  mine: Fields,
  { look, timeAt }: { look: HoursLook; timeAt: TimeAt },
): Changes {
  const before = fieldsOf(stored, look);
  const changes: Changes = {};
  const { first, second } = mine;
  if (!isSame(first, before.first) && first.day && first.minutes !== null)
    changes.TimeDisplayed1 = timeAt(first.day, first.minutes);
  if (!isSame(second, before.second))
    changes.TimeDisplayed2 = second.day && second.minutes !== null ? timeAt(second.day, second.minutes) : null;
  if (mine.status !== before.status) changes.ClockStatus = mine.status;
  if (mine.note !== before.note) changes.Note = mine.note;
  if (mine.clinic !== before.clinic) changes.ClinicNum = mine.clinic || null;

  // Hours by hand of a break count nowhere: a span that becomes one loses them.
  const isBreak = mine.status === "Break" && before.status !== "Break";
  const hours = (field: "adjust" | "overtime" | "rate2" | "rate3", old: number): string => {
    const seconds = isBreak ? null : typedOr(mine[field], old, look);
    return seconds === null || seconds === undefined ? notEntered : toHms(seconds);
  };
  const adjust = hours("adjust", secondsOf(stored.Adjust));
  if (isBreak ? before.adjust !== "" : mine.adjust !== before.adjust) {
    changes.AdjustIsOverridden = adjust !== notEntered || (mine.adjust.trim() !== "" && !isBreak);
    changes.Adjust = changes.AdjustIsOverridden ? adjust : "00:00:00";
  }
  for (const [field, name] of [
    ["overtime", "OTimeHours"],
    ["rate2", "Rate2Hours"],
    ["rate3", "Rate3Hours"],
  ] as const)
    if (isBreak ? before[field] !== "" : mine[field] !== before[field])
      changes[name] = hours(field, secondsOf(stored[name]));
  return changes;
}

/** The sums beside the fields while somebody types. They are shown and never sent. */
export function spansFor(stored: EventRow, mine: Fields, { look, timeAt }: { look: HoursLook; timeAt: TimeAt }) {
  const before = fieldsOf(stored, look);
  const time = (moment: DayTime, old: DayTime, kept: string | null | undefined): number | null => {
    if (isSame(moment, old)) return kept ? Date.parse(kept) : null;
    return moment.day && moment.minutes !== null ? Date.parse(timeAt(moment.day, moment.minutes)) : null;
  };
  const from = time(mine.first, before.first, stored.TimeDisplayed1);
  const to = time(mine.second, before.second, stored.TimeDisplayed2);
  const clocked = from === null || to === null ? null : Math.round((to - from) / 1000);
  const auto = {
    adjust: secondsOf(stored.AdjustAuto),
    overtime: secondsOf(stored.OTimeAuto),
    rate2: secondsOf(stored.Rate2Auto),
    rate3: secondsOf(stored.Rate3Auto),
  };
  const counts = (field: keyof typeof auto) => readHours(mine[field]) ?? auto[field];
  const isShown = clocked !== null && clocked > 0;
  const total = isShown ? clocked + counts("adjust") : null;
  return {
    clocked,
    adjustAuto: auto.adjust,
    overtimeAuto: auto.overtime,
    rate2Auto: auto.rate2,
    rate3Auto: auto.rate3,
    total,
    regular: total === null ? null : total - counts("overtime"),
    rate1: total === null ? null : total - counts("rate2") - counts("rate3"),
  };
}
