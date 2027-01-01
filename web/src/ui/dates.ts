// SPDX-License-Identifier: AGPL-3.0-or-later
// Days without a time or a time zone: a birth date, an appointment's day. Kept as the API writes them, "2027-01-12".
import { createContext, use } from "react";

export type Day = string;

/** Today in the practice's time zone, given by whoever knows that zone. */
export const Today = createContext<Day | null>(null);

/** Today in the practice. Only a part that stands alone in a test has the computer's day: no page is drawn before the practice's zone is known. */
export function useToday(): Day {
  return use(Today) ?? dayOf(new Date());
}

const months = [
  "january",
  "february",
  "march",
  "april",
  "may",
  "june",
  "july",
  "august",
  "september",
  "october",
  "november",
  "december",
];
const firstYear = 1880;
const lastYear = 2100;

function dayOf(date: Date): Day {
  return make(date.getFullYear(), date.getMonth() + 1, date.getDate()) ?? "";
}

/** The day, or null when there is no such one: February 30. */
function make(year: number, month: number, day: number): Day | null {
  const date = new Date(0);
  date.setUTCFullYear(year, month - 1, day);
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return null;
  return toDay(date);
}

const toDay = (date: Date): Day => date.toISOString().slice(0, 10);
const toDate = (day: Day): Date => new Date(`${day}T00:00:00Z`);

export function parts(day: Day): { year: number; month: number; day: number } {
  return { year: Number(day.slice(0, 4)), month: Number(day.slice(5, 7)), day: Number(day.slice(8, 10)) };
}

export function addDays(day: Day, count: number): Day {
  const date = toDate(day);
  date.setUTCDate(date.getUTCDate() + count);
  return toDay(date);
}

/** The same day of another month, or that month's last one: a month after January 31 is February 28. */
export function addMonths(day: Day, count: number): Day {
  const at = parts(day);
  const first = new Date(Date.UTC(at.year, at.month - 1 + count, 1));
  const last = new Date(Date.UTC(at.year, at.month + count, 0)).getUTCDate();
  first.setUTCDate(Math.min(at.day, last));
  return toDay(first);
}

/** 0 is Sunday. */
export const weekday = (day: Day): number => toDate(day).getUTCDay();

/** 01/12/2027, as the Windows app sets its short date. */
export const shortDate = (day: Day | null | undefined): string =>
  day ? `${day.slice(5, 7)}/${day.slice(8, 10)}/${day.slice(0, 4)}` : "";

const long = new Intl.DateTimeFormat("en-US", { dateStyle: "full", timeZone: "UTC" });
const monthYear = new Intl.DateTimeFormat("en-US", { month: "long", year: "numeric", timeZone: "UTC" });

/** Tuesday, January 12, 2027 */
export const longDate = (day: Day): string => long.format(toDate(day));
const dayOfWeek = new Intl.DateTimeFormat("en-US", {
  weekday: "short",
  month: "short",
  day: "numeric",
  timeZone: "UTC",
});
/** Tue, Jan 12 */
export const weekDay = (day: Day): string => dayOfWeek.format(toDate(day));
/** January 2027 */
export const monthName = (day: Day): string => monthYear.format(toDate(day));

const monthDay = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" });

/** For a list of what happened: Today, Dec 29, and with the year from half a year away on: Dec 29, 2025 */
export function dayWords(day: Day, today: Day): string {
  if (day === today) return "Today";
  const isFar = Math.abs(toDate(day).getTime() - toDate(today).getTime()) > 183 * 86_400_000;
  return monthDay.format(toDate(day)) + (isFar ? `, ${parts(day).year}` : "");
}

/** Minutes after midnight as 8:05 AM, or as 8:05 where it is plain which half of the day is meant. */
export function timeText(minutes: number, { isShort = false } = {}): string {
  const hour = Math.floor(minutes / 60) % 24;
  const time = `${hour % 12 || 12}:${String(minutes % 60).padStart(2, "0")}`;
  return isShort ? time : `${time} ${hour < 12 ? "AM" : "PM"}`;
}

export type Typed<T> = { value: T | null; fault: null } | { value: null; fault: string };
const fault = (text: string): { value: null; fault: string } => ({ value: null, fault: text });

/**
 * A date as staff type it into the Windows app (its ValidDate): only digits as 0112, 011227 or 01122027, or 1/12, 1/12/27, 1-12-2027,
 * Jan 12, 2027-01-12. Without a year it is this year. Two digits of a year are 1950 to 2049. Nothing typed is no date, and no fault.
 */
export function readDate(text: string, today: Day): Typed<Day> {
  let typed = text.trim();
  if (!typed) return { value: null, fault: null };
  if (/^\d{4}$|^\d{6}$|^\d{8}$/.test(typed))
    typed = `${typed.slice(0, 2)}/${typed.slice(2, 4)}${typed.length > 4 ? `/${typed.slice(4)}` : ""}`;
  const found = readParts(typed, parts(today).year);
  const day = found && make(...found);
  if (!day) return fault("Invalid date.");
  if (found[0] < firstYear || found[0] > lastYear) return fault(`Valid dates between ${firstYear} and ${lastYear}`);
  return { value: day, fault: null };
}

function readParts(typed: string, thisYear: number): [number, number, number] | null {
  const words = typed
    .toLowerCase()
    .split(/[\s,./-]+/)
    .filter(Boolean);
  const named = words.findIndex((word) => word.length >= 3 && months.some((month) => month.startsWith(word)));
  let month: number | undefined;
  if (named >= 0) {
    month = months.findIndex((name) => name.startsWith(words[named] ?? "")) + 1;
    words.splice(named, 1);
  }
  if (words.length < 1 || words.length > 3 || words.some((word) => !/^\d{1,4}$/.test(word))) return null;
  const numbers = words.map(Number);
  const isYear = (index: number) => (words[index]?.length ?? 0) > 2;
  if (month === undefined) {
    if (isYear(0)) return numbers.length === 3 ? [numbers[0] ?? 0, numbers[1] ?? 0, numbers[2] ?? 0] : null;
    month = numbers.shift();
    words.shift();
  }
  if (month === undefined || numbers.length < 1 || numbers.length > 2) return null;
  // "1/2027" and "Jan 2027" are the first of that month
  if (isYear(0)) return numbers.length === 1 ? [numbers[0] ?? 0, month, 1] : null;
  const year = numbers[1];
  if (year === undefined) return [thisYear, month, numbers[0] ?? 0];
  return [isYear(1) ? year : year + (year < 50 ? 2000 : 1900), month, numbers[0] ?? 0];
}
