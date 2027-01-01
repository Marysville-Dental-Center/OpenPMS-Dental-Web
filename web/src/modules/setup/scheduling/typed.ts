// SPDX-License-Identifier: AGPL-3.0-or-later
// Times, lengths and codes as people type them in a rule set for booking online, and as the API has them (SchedulingRuleLogic.cs,
// SchedulingReleaseRulesLogic.cs).
import type { Schemas } from "../../../api/types";

type Range = Schemas["SchedulingTimeRange"];
type Times = Schemas["SchedulingReleaseWindowPattern"];
export type Weekday = Schemas["SchedulingWeekday"];
export const weekdays: readonly Weekday[] = [
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
  "Sunday",
];

/** "1:30" in minutes; nothing when it is no length. Up to 999:59. */
export function lengthOf(text: string): number | null {
  const [, hours, minutes] = /^(\d{1,3}):([0-5]\d)$/.exec(text.trim()) ?? [];
  return hours === undefined ? null : Number(hours) * 60 + Number(minutes);
}
export const lengthTo = (text: string): string => {
  const [hours = "0", minutes = "00"] = text.trim().split(":");
  return `${hours.padStart(2, "0")}:${minutes}:00`;
};
/** Another length, with seconds, stays as it is until somebody changes it. */
export const lengthFrom = (text: string | null | undefined, without: string): string => {
  if (!text) return without;
  const [, hours, minutes, seconds] = /^(\d{1,3}):([0-5]\d):([0-5]\d)$/.exec(text) ?? [];
  return seconds === "00" ? `${Number(hours)}:${minutes}` : text;
};

/** "8:00" in minutes of the day. Only an end may be 24:00. */
export function timeOfDay(text: string, mayBeEnd = false): number | null {
  const [, hours, minutes] = /^(\d{1,2}):([0-5]\d)$/.exec(text.trim()) ?? [];
  if (hours === undefined) return null;
  const all = Number(hours) * 60 + Number(minutes);
  return all < 24 * 60 || (mayBeEnd && all === 24 * 60) ? all : null;
}
export const timeTo = (minutes: number): string =>
  `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;

type Read<Value> = { value: Value; fault: null } | { value: null; fault: string };
const wrong = (fault: string) => ({ value: null, fault });

/** "12:00-13:00, 15:00-15:30" */
export function readBreaks(text: string): Read<readonly Range[]> {
  const items = text
    .split(/[,;\n]/)
    .map((one) => one.trim())
    .filter(Boolean);
  if (items.length > 10) return wrong("at most 10 breaks a day.");
  const value: Range[] = [];
  for (const item of items) {
    const ends = item.split(/[-–]/);
    const [start, end] = [timeOfDay(ends[0] ?? ""), timeOfDay(ends[1] ?? "", true)];
    if (ends.length !== 2 || start === null || end === null)
      return wrong(`the break ${item} is not Start-End (12:00-13:00).`);
    if (end <= start) return wrong(`the break ${item} ends before it starts.`);
    value.push({ Start: timeTo(start), End: timeTo(end) });
  }
  return { value, fault: null };
}
export const showBreaks = (breaks: readonly Range[] | undefined): string =>
  (breaks ?? []).map(({ Start, End }) => `${Start}-${End}`).join(", ");

const short = weekdays.map((day) => day.slice(0, 2).toLowerCase());
/** "Mo-Fr, Su"; nothing named are all days. */
function daysOf(text: string): readonly Weekday[] | null {
  const days = new Set<number>();
  for (const part of text.split(/[\s,]+/).filter(Boolean)) {
    const ends = part.split(/[-–]/).map((one) => short.indexOf(one.slice(0, 2).toLowerCase()));
    const [from = -1, to = from] = ends;
    if (ends.length > 2 || from < 0 || to < 0) return null;
    for (let at = from; ; at = (at + 1) % 7) {
      days.add(at);
      if (at === to) break;
    }
  }
  return weekdays.filter((_, at) => days.has(at));
}
/** "Mo-Fr 08:00-12:00; Sa 09:00-12:00" */
export function readTimes(text: string): Read<readonly Times[]> {
  const items = text
    .split(/[;\n]/)
    .map((one) => one.trim())
    .filter(Boolean);
  if (items.length > 50) return wrong("at most 50 times.");
  const value: Times[] = [];
  for (const item of items) {
    const [, named, from, until] = /^(.*?)\s*(\d{1,2}:[0-5]\d)\s*[-–]\s*(\d{1,2}:[0-5]\d)$/.exec(item) ?? [];
    if (named === undefined) return wrong(`"${item}" is not days and hours (Mo-Fr 08:00-12:00).`);
    const days = daysOf(named);
    if (!days) return wrong(`"${item}": days are written Mo Tu We Th Fr Sa Su, or a range such as Mo-Fr.`);
    const [start, end] = [timeOfDay(from ?? ""), timeOfDay(until ?? "", true)];
    if (start === null || end === null) return wrong(`"${item}": the hours are not times of day (08:00-12:00).`);
    if (end <= start) return wrong(`"${item}" ends before it starts.`);
    const isAll = days.length === 0 || days.length === 7;
    value.push({ ...(!isAll && { Days: [...days] }), Start: timeTo(start), End: timeTo(end) });
  }
  return { value, fault: null };
}
/** Days that follow each other as a range: "Mo-Fr". */
export function showDays(days: readonly Weekday[], letters = 2): string {
  const at = weekdays.flatMap((day, place) => (days.includes(day) ? [place] : []));
  const runs: number[][] = [];
  for (const place of at) {
    const run = runs.at(-1);
    if (run?.at(-1) === place - 1) run.push(place);
    else runs.push([place]);
  }
  const name = (place = 0) => (weekdays[place] ?? "").slice(0, letters);
  return runs
    .map((run) => (run.length > 2 ? `${name(run[0])}-${name(run.at(-1))}` : run.map((one) => name(one)).join(", ")))
    .join(", ");
}
export const showTimes = (times: readonly Times[] | undefined): string =>
  (times ?? [])
    .map(({ Days = [], Start, End }) => [showDays(Days), `${Start}-${End}`].filter(Boolean).join(" "))
    .join("; ");

/** "EX110, EX140-EX394". `isCode` is asked of single codes only: a range may begin where there is none. */
export function readCodes(text: string, isCode: (code: string) => boolean): Read<readonly string[]> {
  const value = text
    .replace(/\s*[-–]\s*/g, "-")
    .split(/[\s,;]+/)
    .filter(Boolean);
  if (value.length === 0) return wrong("type the procedure codes the rule covers (EX110, EX140-EX394).");
  for (const one of value) {
    const [from = "", to, ...more] = one.split("-");
    if (more.length > 0 || [from, to ?? from].some((end) => !/^[A-Za-z0-9.]{1,15}$/.test(end)))
      return wrong(`"${one}" is not a procedure code or a range of them (EX140-EX394).`);
    if (to !== undefined && from > to) return wrong(`the range ${one} ends before it starts.`);
    if (to === undefined && !isCode(one)) return wrong(`${one} is not a procedure code.`);
  }
  return { value: [...new Set(value)], fault: null };
}

/** Nothing typed is `null`; `undefined` is no such number. */
export function wholeOf(text: string, from: number, to: number): number | null | undefined {
  if (!text.trim()) return null;
  const value = Number(text.trim());
  return /^\d+$/.test(text.trim()) && value >= from && value <= to ? value : undefined;
}
