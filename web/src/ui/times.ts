// SPDX-License-Identifier: AGPL-3.0-or-later
// Times of a day as minutes after midnight, typed as staff type them: 930, 9:30, 2p, 14:15.
import type { Typed } from "./dates";

export const dayLong = 24 * 60;

/** The time of the API ("09:30:00", or the end of "2027-01-11T09:30:00") in minutes. */
export function timeFrom(text: string | null | undefined): number | null {
  const found = /(?:^|T)(\d{1,2}):(\d\d)/.exec(text ?? "");
  return found ? Number(found[1]) * 60 + Number(found[2]) : null;
}

const two = (number: number) => String(number).padStart(2, "0");
/** As the API takes it: 09:30:00 */
export const timeTo = (minutes: number): string => `${two(Math.floor(minutes / 60))}:${two(minutes % 60)}:00`;

/**
 * Nothing typed is no time, and no fault. Without a or p an hour from 7 to 11 is in the morning and one from 12 to 6 in the afternoon, which
 * is when a practice is open; 0630 and 18:00 say it by themselves.
 */
export function readTime(text: string): Typed<number> {
  const typed = text.trim().toLowerCase();
  if (!typed) return { value: null, fault: null };
  const found = /^(\d{1,2})(?::?(\d\d))?\s*(?:(a|p)\.?m?\.?)?$/.exec(typed);
  const hour = Number(found?.[1] ?? 99);
  const minute = Number(found?.[2] ?? 0);
  const half = found?.[3];
  if (hour > 23 || minute > 59 || (half && (hour === 0 || hour > 12))) return { value: null, fault: "Invalid time." };
  const isPlain = !half && (hour === 0 || hour > 12 || typed.startsWith("0"));
  const isLate = half ? half === "p" : hour < 7 || hour === 12;
  return { value: (isPlain ? hour : (hour % 12) + (isLate ? 12 : 0)) * 60 + minute, fault: null };
}
