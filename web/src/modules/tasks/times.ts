// SPDX-License-Identifier: AGPL-3.0-or-later
// Day and time as they stand in the API's text: they are the practice's already, so no time zone is asked.
import { addDays, type Day, dayWords, shortDate, timeText } from "../../ui/dates";

export const dayOf = (time: string | null | undefined): Day => time?.slice(0, 10) ?? "";

/** Since midnight. */
export const minutesOf = (time: string): number => Number(time.slice(11, 13)) * 60 + Number(time.slice(14, 16));

/** 1/12/2027 8:55 AM */
export const dayAndTime = (time: string | null | undefined): string =>
  time ? `${shortDate(dayOf(time))} ${timeText(minutesOf(time))}` : "";

/** In a list: 8:55 AM for today, Yesterday, Dec 29, and with the year where it is another one. */
export function shortTime(time: string | null | undefined, today: Day): string {
  if (!time) return "";
  const day = dayOf(time);
  if (day === today) return timeText(minutesOf(time));
  return day === addDays(today, -1) ? "Yesterday" : dayWords(day, today);
}
