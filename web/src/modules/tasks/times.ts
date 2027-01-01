// SPDX-License-Identifier: AGPL-3.0-or-later
// Day and time as they stand in the API's text: they are the practice's already, so no time zone is asked.
import { nowIn } from "../../app/clock";
import { type Day, shortDate } from "../../ui/dates";

export const dayOf = (time: string | null | undefined): Day => time?.slice(0, 10) ?? "";

/** Since midnight. */
export const minutesOf = (time: string): number => Number(time.slice(11, 13)) * 60 + Number(time.slice(14, 16));

/** 8:55 AM */
export function clock(minutes: number): string {
  const hour = Math.floor(minutes / 60);
  return `${hour % 12 || 12}:${String(minutes % 60).padStart(2, "0")} ${hour < 12 ? "AM" : "PM"}`;
}

/** 1/12/2027 8:55 AM */
export const dayAndTime = (time: string | null | undefined): string =>
  time ? `${shortDate(dayOf(time))} ${clock(minutesOf(time))}` : "";

/** What is from today needs no date: "8:55 AM", otherwise "1/12/2027". */
export const shortTime = (time: string | null | undefined, today: Day): string =>
  time ? (dayOf(time) === today ? clock(minutesOf(time)) : shortDate(dayOf(time))) : "";

const typed = /^(\d{1,2})(?::?([0-5]\d))?(?::[0-5]\d)?\s*([ap])?\.?\s*m?\.?$/i;

/** A time as staff type it: "8:55 AM", "855a", "8 am", "14:30". Null when there is no such time. */
export function readTime(text: string): number | null {
  const [, hours, minutes = "0", half] = typed.exec(text.trim()) ?? [];
  const hour = Number(hours);
  if (hours === undefined || hour > (half ? 12 : 23) || (half && hour === 0)) return null;
  return (half ? (hour % 12) + (half.toLowerCase() === "p" ? 12 : 0) : hour) * 60 + Number(minutes);
}

/** What the clock in that zone is ahead of UTC at that moment, in minutes. Without a zone that the browser knows: the computer's own. */
function aheadAt(moment: number, zone: string | undefined): number {
  const now = nowIn(zone, moment);
  return Math.round((Date.parse(`${now.day}T00:00:00Z`) - moment) / 60_000) + now.minutes;
}

const two = (number: number) => String(number).padStart(2, "0");

/** As the API wants it, with the practice's offset on that day: "2027-07-12T08:55:00-07:00". */
export function timeAt(day: Day, minutes: number, zone: string | undefined): string {
  const local = `${day}T${two(Math.floor(minutes / 60))}:${two(minutes % 60)}:00`;
  const asUtc = Date.parse(`${local}Z`);
  const ahead = aheadAt(asUtc - aheadAt(asUtc, zone) * 60_000, zone);
  const size = Math.abs(ahead);
  return `${local}${ahead < 0 ? "-" : "+"}${two(Math.floor(size / 60))}:${two(size % 60)}`;
}
