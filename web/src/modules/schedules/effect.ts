// SPDX-License-Identifier: AGPL-3.0-or-later
// What a copy or a clear will change, counted from what the calendar shows, so that somebody sees the numbers before they say yes. The server
// does it by the same rules and has the last word (copySchedules, clearSchedules).
import type { Day } from "../../ui/dates";
import { isHoliday, isTimed, type Row, whoseOf } from "./blocks";
import { isIn, type View } from "./days";

/** What goes along: the people that are ticked, and the notes. */
export interface Scope {
  ProvNums: readonly number[];
  EmployeeNums: readonly number[];
  withPractice: boolean;
  withClinic: boolean;
  /** `0`: none is chosen, so the notes of every clinic. */
  ClinicNum: number;
}

/** A note or a holiday that the ticks for the notes let through. */
const isOfNotes = ({ ClinicNum }: Row, scope: Scope): boolean =>
  ClinicNum ? scope.withClinic && (!scope.ClinicNum || scope.ClinicNum === ClinicNum) : scope.withPractice;
const isWithin = (one: Row, scope: Scope): boolean => {
  if (one.SchedType === "Provider") return scope.ProvNums.includes(one.ProvNum ?? 0);
  if (one.SchedType === "Employee") return scope.EmployeeNums.includes(one.EmployeeNum ?? 0);
  return one.SchedType === "Practice" && isOfNotes(one, scope);
};

export interface Effect {
  /** The days that get or lose something. */
  days: number;
  /** Entries that are made. */
  made: number;
  /** Entries on the target days that go: hours and notes of whoever goes along. */
  removed: number;
  /** Entries on the target days that stay beside the new ones. */
  kept: number;
  /** Holidays that stay as they are, with their days. */
  holidays: number;
  /** Holidays whose day gets hours all the same, as the notes don't go along. */
  ignored: number;
  /** Who has hours there and nothing in what is copied: they only lose, so many entries each. */
  losing: ReadonlyMap<string, number>;
  /** How many more people have nothing in what is copied. They have nothing there either, so for them nothing changes. */
  idle: number;
}

function byDay(rows: readonly Row[]): ReadonlyMap<Day, readonly Row[]> {
  const days = new Map<Day, Row[]>();
  for (const row of rows) days.set(row.SchedDate, [...(days.get(row.SchedDate) ?? []), row]);
  return days;
}

/** `rows`: all of the days that are copied and the days they go to, the notes too. */
export function effectOfCopy(
  pairs: readonly { from: Day; to: Day }[],
  rows: readonly Row[],
  scope: Scope,
  isReplacing: boolean,
): Effect {
  const days = byDay(rows);
  const of = (day: Day) => days.get(day) ?? [];
  const isOff = (day: Day) => of(day).some((one) => isHoliday(one) && isOfNotes(one, scope));
  const goes = (day: Day) => (isOff(day) ? [] : of(day).filter((one) => !isHoliday(one) && isWithin(one, scope)));
  const copied = new Set([...new Set(pairs.map(({ from }) => from))].flatMap(goes).map(whoseOf));
  const losing = new Map<string, number>();
  const sum = { days: 0, made: 0, removed: 0, kept: 0, holidays: 0, ignored: 0 };
  for (const { from, to } of pairs) {
    if (isOff(to)) {
      sum.holidays += 1;
      continue;
    }
    if (of(to).some(isHoliday)) sum.ignored += 1;
    const made = goes(from).length;
    const there = of(to).filter((one) => !isHoliday(one) && isWithin(one, scope));
    sum.made += made;
    if (!isReplacing) sum.kept += there.length;
    else {
      sum.removed += there.length;
      for (const one of there) {
        const whose = whoseOf(one);
        if (whose && !copied.has(whose)) losing.set(whose, (losing.get(whose) ?? 0) + 1);
      }
    }
    if (made > 0 || (isReplacing && there.length > 0)) sum.days += 1;
  }
  const chosen = [...scope.ProvNums.map((num) => `p${num}`), ...scope.EmployeeNums.map((num) => `e${num}`)];
  const idle = chosen.filter((whose) => !copied.has(whose) && !losing.has(whose)).length;
  return { ...sum, losing, idle };
}

/** Never a holiday. */
export function effectOfClear(rows: readonly Row[], view: View, scope: Scope) {
  const gone = rows.filter((one) => isIn(view, one.SchedDate) && !isHoliday(one) && isWithin(one, scope));
  return {
    removed: gone.length,
    days: new Set(gone.map((one) => one.SchedDate)).size,
    hours: gone.filter(isTimed).length,
    people: new Set(gone.map(whoseOf).filter(Boolean)).size,
  };
}
