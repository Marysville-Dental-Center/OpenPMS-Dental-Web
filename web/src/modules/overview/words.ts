// SPDX-License-Identifier: AGPL-3.0-or-later
// Days, times and amounts as this page says them.
import { addDays, type Day, dayWords, timeText, weekday } from "../../ui/dates";
import { dollars } from "../../ui/money";

const dayNames = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/** $1,050, and $1,050.50 where there are cents: for a maximum, which is mostly a round sum. */
export const wholeDollars = (amount: number): string => dollars(amount).replace(/\.00$/, "");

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

/** Of a visit to come: Today, 9:00 AM; Tomorrow, 9:00 AM; Tue, Jan 12, 9:00 AM. */
export function visitWords({ day, minutes }: Moment, today: Day): string {
  const near = day === today ? "Today" : day === addDays(today, 1) ? "Tomorrow" : null;
  const words = near ?? `${dayNames[weekday(day)]}, ${dayWords(day, today)}`;
  return minutes === null ? words : `${words}, ${timeText(minutes)}`;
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
