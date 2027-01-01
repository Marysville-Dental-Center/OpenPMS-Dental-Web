// SPDX-License-Identifier: AGPL-3.0-or-later
// A day with a time, as it is typed, and as the API takes it.
import { type Day, readDate, type Typed } from "../../../ui/dates";

const wrong = { value: null, fault: "Invalid date." } as const;

/** The practice's `timeAt` (app/clock.tsx): a time with the offset that its clocks have on that day. */
export type TimeAt = (day: Day, minutes: number) => string;

/** "3/9/2027 2:05 PM" is 2027-03-09T14:05:00, the time in the practice: to compare, and not to send. Without a time it is midnight. Nothing typed is no time, and no fault. */
export function readDayTime(text: string, today: Day): Typed<string> {
  if (!text.trim()) return { value: null, fault: null };
  const match = /^(.*?)(?:\s+(\d{1,2}):(\d{2})(?::\d{2})?\s*([ap]m?)?)?$/i.exec(text.trim());
  const [, date = "", typedHour = "0", minute = "00", half = ""] = match ?? [];
  const { value: day, fault } = readDate(date, today);
  if (fault !== null) return { value: null, fault };
  const number = Number(typedHour);
  if (!day || Number(minute) > 59 || number > 23 || (half && (number < 1 || number > 12))) return wrong;
  const hour = half ? (number % 12) + (half.toLowerCase().startsWith("p") ? 12 : 0) : number;
  return { value: `${day}T${String(hour).padStart(2, "0")}:${minute}:00`, fault: null };
}

/** What was typed, as it is sent: a time without its offset is refused. Nothing typed, or nothing that can be read, is null. */
export function sentDayTime(text: string, today: Day, timeAt: TimeAt): string | null {
  const { value } = readDayTime(text, today);
  if (value === null) return null;
  const [hour = 0, minute = 0] = value.slice(11, 16).split(":").map(Number);
  return timeAt(value.slice(0, 10), hour * 60 + minute);
}
