// SPDX-License-Identifier: AGPL-3.0-or-later
// Days, times and amounts as this page says them.
import { addDays, type Day, parts, weekday } from "../../ui/dates";
import { showMoney, toCents } from "../../ui/money";

const monthNames = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const dayNames = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/** $212.40, and -$86.00 */
export const dollars = (amount: number): string => `${amount < 0 ? "-" : ""}$${showMoney(toCents(Math.abs(amount)))}`;

export interface Moment {
  day: Day;
  /** Since midnight; null where the program has written no time. */
  minutes: number | null;
}

/** The practice's day and time of a moment that is told in UTC. */
export type Zone = (at: number) => { day: Day; minutes: number };

/**
 * The practice's day and time of a moment. Times of the practice's records carry its offset, so they stand in the text. The API's own records
 * are in UTC: those `inPractice` turns into the practice's time.
 */
export function momentOf(at: string | null | undefined, inPractice: Zone): Moment | null {
  if (!at) return null;
  if (at.endsWith("Z")) return inPractice(Date.parse(at));
  const time = /T(\d\d):(\d\d)/.exec(at);
  const minutes = time ? Number(time[1]) * 60 + Number(time[2]) : 0;
  // The program writes midnight where no time was entered.
  return { day: at.slice(0, 10), minutes: minutes || null };
}

/** 8:52 AM */
export function timeWords(minutes: number): string {
  const hour = Math.floor(minutes / 60);
  return `${hour % 12 || 12}:${String(minutes % 60).padStart(2, "0")} ${hour < 12 ? "AM" : "PM"}`;
}

/** Today, Dec 29, and Dec 29, 2025 in another year. */
export function dayWords(day: Day, today: Day): string {
  if (day === today) return "Today";
  const at = parts(day);
  const text = `${monthNames[at.month - 1]} ${at.day}`;
  return at.year === parts(today).year ? text : `${text}, ${at.year}`;
}

/** Of a visit to come: Today, 9:00 AM; Tomorrow, 9:00 AM; Tue, Jan 12, 9:00 AM. */
export function visitWords({ day, minutes }: Moment, today: Day): string {
  const near = day === today ? "Today" : day === addDays(today, 1) ? "Tomorrow" : null;
  const words = near ?? `${dayNames[weekday(day)]}, ${dayWords(day, today)}`;
  return minutes === null ? words : `${words}, ${timeWords(minutes)}`;
}

/** The first line that says something. */
export const firstLine = (text: string | undefined): string =>
  (text ?? "")
    .split(/\r?\n/)
    .map((line) => line.trim())
    .find(Boolean) ?? "";

/** The parts that say something, with a dot between. */
export const joined = (...texts: readonly (string | null | undefined | false)[]): string =>
  texts.filter(Boolean).join(" · ");
