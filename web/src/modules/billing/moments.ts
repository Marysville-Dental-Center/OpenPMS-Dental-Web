// SPDX-License-Identifier: AGPL-3.0-or-later
// A time of the API as staff read it. It carries the practice's offset, so day and time stand in the text. Only what ends in "Z" has to be
// brought into the practice's zone first.
import { type Day, shortDate } from "../../ui/dates";

export interface Moment {
  day: Day;
  /** Since midnight. */
  minutes: number;
}

/** `useInPractice` of the clock: a moment in the practice's zone. */
export type Zoned = (at: number) => Moment;
let practice: Zoned | undefined;
/** Each page of billing says it when it opens, so that no list shows a time of the server's own work (runs, batches, holds) in UTC. */
export const knowZone = (zoned: Zoned): void => {
  practice = zoned;
};

/** Nothing for what is no time. */
export function momentOf(time: string | null | undefined, zoned = practice): Moment | null {
  const parts = /^(\d{4}-\d\d-\d\d)T(\d\d):(\d\d)/.exec(time ?? "");
  if (!time || !parts) return null;
  if (time.endsWith("Z") && zoned) return zoned(Date.parse(time));
  return { day: parts[1] as Day, minutes: Number(parts[2]) * 60 + Number(parts[3]) };
}

export function timeText(minutes: number): string {
  const hour = Math.floor(minutes / 60) % 24;
  return `${hour % 12 || 12}:${String(minutes % 60).padStart(2, "0")} ${hour < 12 ? "AM" : "PM"}`;
}

export const momentText = (moment: Moment | null): string =>
  moment ? `${shortDate(moment.day)} ${timeText(moment.minutes)}` : "";

/** The time alone is enough for what was today. */
export const momentShort = (moment: Moment | null, today: Day): string =>
  moment?.day === today ? timeText(moment.minutes) : momentText(moment);
