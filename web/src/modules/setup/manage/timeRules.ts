// SPDX-License-Identifier: AGPL-3.0-or-later
// Pay periods and the rules of time cards (FormPayPeriodEdit.cs, FormPayPeriodManager.cs, FormTimeCardRuleEdit.cs).
import type { Schemas } from "../../../api/types";
import type { ListRows } from "../../../app/lists";
import { addDays, addMonths, type Day, parts, shortDate, weekday } from "../../../ui/dates";

export interface Period {
  DateStart: Day | null;
  DateStop: Day | null;
  DatePaycheck: Day | null;
}
export type Rule = ListRows["TimeCardRules"];

export const inOrder = <One extends Period>(all: readonly One[]): readonly One[] =>
  all.toSorted((one, other) => (one.DateStart ?? "").localeCompare(other.DateStart ?? ""));

const overlaps = (one: Period, other: Period): boolean =>
  (one.DateStart ?? "9") <= (other.DateStop ?? "") && (one.DateStop ?? "") >= (other.DateStart ?? "9");

/** `others`: those that are there beside it. */
export function periodFault(period: Period, others: readonly Period[]): string | null {
  const { DateStart, DateStop, DatePaycheck } = period;
  if (!DateStart || !DateStop) return "Start and end dates are required.";
  if (!DatePaycheck) return "The paycheck date is required.";
  if (DateStart > DateStop) return "The End Date cannot be before the Start Date. Please change the date range.";
  if (DateStop > DatePaycheck)
    return "The Paycheck Date must be on or after the End Date. Please change the End Date or the Paycheck Date.";
  const met = others.find((one) => overlaps(one, period));
  return met
    ? `This pay period overlaps with the one from ${shortDate(met.DateStart)} to ${shortDate(met.DateStop)}.`
    : null;
}

/** The one after the last, of two weeks. */
export function nextPeriod(all: readonly Period[], today: Day): Period {
  const last = all
    .map(({ DateStop }) => DateStop ?? "")
    .sort()
    .at(-1);
  const DateStart = last ? addDays(last, 1) : today;
  const DateStop = addDays(DateStart, 13);
  return { DateStart, DateStop, DatePaycheck: addDays(DateStop, 4) };
}

export type Interval = NonNullable<Schemas["PayPeriodSettings"]["PayPeriodIntervalSetting"]>;
export const intervals: readonly { value: Interval; text: string; count: string }[] = [
  { value: "Weekly", text: "Weekly", count: "52" },
  { value: "BiWeekly", text: "Every 2 weeks", count: "26" },
  { value: "Monthly", text: "Monthly", count: "12" },
  { value: "SemiMonthly", text: "Twice a month", count: "24" },
];

export interface Making {
  start: Day | null;
  interval: Interval;
  /** So many of them, as it is typed. */
  count: string;
  /** The day of the week of the paychecks: 1 is Sunday; 0 is none. */
  payDay: number;
  /** Without such a day: so many days after the period. */
  daysAfter: string;
  withoutWeekends: boolean;
  /** Friday before, otherwise Monday after. */
  isBefore: boolean;
  /** Twice a month: the two days, or the second is the month's last. They end a period, or are days of pay. */
  first: string;
  second: string;
  isLast: boolean;
  isPayDate: boolean;
}

const whole = (text: string, least: number, most: number): number | null =>
  /^\d{1,4}$/.test(text.trim()) && Number(text) >= least && Number(text) <= most ? Number(text) : null;

export function makingFault(making: Making): string | null {
  const { start, interval, count, payDay, daysAfter, first, second, isLast } = making;
  if (!start) return "The start date is required.";
  if (whole(count, 1, 200) === null) return "The number of pay periods must be 1 to 200.";
  if ((payDay === 0 || interval === "SemiMonthly") && whole(daysAfter, 0, 200) === null)
    return "The days after the pay period must be 0 to 200.";
  if (interval !== "SemiMonthly") return null;
  const one = whole(first, 1, 31);
  const two = isLast ? 31 : whole(second, 1, 31);
  if (one === null || two === null) return "The two days must be days of the month.";
  if (two <= one) return "The second day must be later than the first.";
  if (one >= 29 || (!isLast && two >= 29)) return "Day must be less than 29.";
  const short = "Pay Periods must be at least 5 days long.";
  if (isLast) return one <= 4 || one >= 26 ? short : null;
  return two - one <= 4 || two - one >= 27 ? short : null;
}

const dayOf = (day: Day): number => parts(day).day;
const firstOf = (day: Day): Day => addDays(day, 1 - dayOf(day));
/** That day of the same month, or the month's last one. */
const inMonth = (day: Day, number: number | "last"): Day =>
  number === "last" ? addDays(addMonths(firstOf(day), 1), -1) : addDays(firstOf(day), number - 1);

/** Of the days of pay on a weekend. 0: it isn't on one. */
function weekendShift(pay: Day, isBefore: boolean): number {
  const day = weekday(pay);
  if (day === 6) return isBefore ? -1 : 2;
  if (day === 0) return isBefore ? -2 : 1;
  return 0;
}

/** The periods, without a look at those that are there. Only after `makingFault` has found nothing. */
export function make(making: Making): readonly Period[] {
  const { start, interval, payDay, withoutWeekends, isBefore, isPayDate } = making;
  if (!start) return [];
  const count = Number(making.count);
  const after = Number(making.daysAfter) || 0;
  if (interval === "SemiMonthly") {
    const first = Number(making.first);
    const second = making.isLast ? ("last" as const) : Number(making.second);
    const ends = (month: Day): Day[] => [inMonth(month, first), inMonth(month, second)];
    // The chosen days are the last days of periods, or those of their pay.
    const from = isPayDate ? addDays(start, after) : start;
    const all = Array.from({ length: Math.ceil(count / 2) + 3 }, (_, at) =>
      ends(addMonths(firstOf(addMonths(firstOf(from), -1)), at)),
    ).flat();
    const at = all.findIndex((end) => end >= from);
    const made: Period[] = [];
    for (const [place, end] of all.slice(at, at + count).entries()) {
      const own = isPayDate ? addDays(end, -after) : end;
      const before = all[at - 1] ?? end;
      const begins = made[place - 1]?.DateStop ?? (isPayDate ? addDays(before, -after) : before);
      let pay = addDays(own, after);
      let stop = own;
      const shift = withoutWeekends ? weekendShift(pay, isBefore) : 0;
      pay = addDays(pay, shift);
      // Paid before the weekend, the period ends so much earlier that the days between stay.
      if (shift < 0) stop = addDays(pay, -after);
      made.push({ DateStart: addDays(begins, 1), DateStop: stop, DatePaycheck: pay });
    }
    return made;
  }
  return Array.from({ length: count }, (_, at) => {
    const begins =
      interval === "Monthly" ? addMonths(start, at) : addDays(start, at * (interval === "Weekly" ? 7 : 14));
    const next = interval === "Monthly" ? addMonths(start, at + 1) : addDays(begins, interval === "Weekly" ? 7 : 14);
    const stop = addDays(next, -1);
    if (payDay > 0) {
      // Never the last day of the period itself.
      const ahead = (payDay - 1 - weekday(stop) + 7) % 7 || 7;
      return { DateStart: begins, DateStop: stop, DatePaycheck: addDays(stop, ahead) };
    }
    const pay = addDays(stop, after);
    let shift = withoutWeekends ? weekendShift(pay, isBefore) : 0;
    // Not back to the last day or before it.
    if (shift < 0 && addDays(pay, shift) <= stop) shift = weekendShift(pay, false);
    return { DateStart: begins, DateStop: stop, DatePaycheck: addDays(pay, shift) };
  });
}

export function madeFault(made: readonly Period[], stored: readonly Period[]): string | null {
  if (made.length === 0) return "Pay periods must be generated first.";
  for (const [at, one] of made.entries()) {
    const fault = periodFault(one, [...stored, ...made.filter((_, other) => other !== at)]);
    if (fault) return `${shortDate(one.DateStart)} to ${shortDate(one.DateStop)}: ${fault}`;
  }
  return null;
}

/* Rules */

/** The API has times and durations as "08:00:00"; 0 is none. */
export const minutesIn = (text: string | undefined): number | null => {
  const [, hours = "0", minutes = "0"] = /^(\d+):(\d\d)/.exec(text ?? "") ?? [];
  return Number(hours) * 60 + Number(minutes) || null;
};
const two = (number: number) => String(number).padStart(2, "0");
export const hmsOf = (minutes: number | null): string =>
  `${two(Math.floor((minutes ?? 0) / 60))}:${two((minutes ?? 0) % 60)}:00`;
/** "8", "8:00", "8.5" */
export function hoursIn(text: string): { value: number | null; fault: string | null } {
  const typed = text.trim();
  if (!typed) return { value: null, fault: null };
  const [, hours, minutes] = /^(\d{1,2}):([0-5]\d)$/.exec(typed) ?? [];
  const value = hours
    ? Number(hours) * 60 + Number(minutes)
    : /^\d{0,2}(\.\d+)?$/.test(typed)
      ? Math.round(Number(typed) * 60)
      : 0;
  return value > 0 && value < 24 * 60 ? { value, fault: null } : { value: null, fault: "Over hours per day invalid." };
}
export const hoursText = (minutes: number | null): string =>
  minutes === null ? "" : `${Math.floor(minutes / 60)}:${two(minutes % 60)}`;

export interface RuleDraft {
  /** Nobody is everyone. */
  employees: readonly number[];
  hours: string;
  before: number | null;
  after: number | null;
  clockIn: number | null;
  IsOvertimeExempt: boolean;
  HasWeekendRate3: boolean;
}

export function ruleFault(draft: RuleDraft): string | null {
  const hours = hoursIn(draft.hours);
  if (hours.fault) return hours.fault;
  const { before, after, clockIn, IsOvertimeExempt, HasWeekendRate3 } = draft;
  return hours.value || before || after || clockIn || IsOvertimeExempt || HasWeekendRate3
    ? null
    : "At least one Time Card Rule option must be specified.";
}

/** Rules that can't be used together, for each who has such ones. The window couldn't be closed with them; here it is said all the time. */
export function rulesAtOdds(rules: readonly Rule[], nameOf: (employee: number) => string): readonly string[] {
  const isAtOdds = (own: readonly Rule[]) =>
    own.some((one) => minutesIn(one.AfterTimeOfDay) || minutesIn(one.BeforeTimeOfDay)) &&
    own.some((one) => minutesIn(one.OverHoursPerDay));
  const everyone = rules.filter(({ EmployeeNum }) => !EmployeeNum);
  if (isAtOdds(everyone)) return ["All Employees"];
  return [...new Set(rules.flatMap(({ EmployeeNum }) => EmployeeNum || []))]
    .filter((one) => isAtOdds([...everyone, ...rules.filter(({ EmployeeNum }) => EmployeeNum === one)]))
    .map(nameOf);
}

/**
 * Whether an employee is offered in a clinic, by the users that are theirs (Employees.GetEmpsForClinic). 0 is the headquarters, which has those
 * who belong to no clinic by themselves.
 */
export function worksIn(
  employee: number,
  clinic: number,
  users: readonly Pick<ListRows["Userods"], "UserNum" | "EmployeeNum" | "ClinicNum">[],
  userClinics: readonly Pick<ListRows["UserClinics"], "UserNum" | "ClinicNum">[],
): boolean {
  const own = users.filter(({ EmployeeNum }) => EmployeeNum === employee);
  if (own.length === 0) return clinic === 0;
  return own.some((user) => {
    if (!user.ClinicNum) return clinic === 0;
    const may = userClinics.filter(({ UserNum }) => UserNum === user.UserNum);
    return may.length === 0 || (clinic !== 0 && may.some(({ ClinicNum }) => ClinicNum === clinic));
  });
}
