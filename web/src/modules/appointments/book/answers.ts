// SPDX-License-Identifier: AGPL-3.0-or-later
// The names of what the book reads, and the times in it.

import type { Operations, Schemas } from "../../../api/types";
import type { ListRows, Lists } from "../../../app/lists";

export type Period = Operations["getAppointmentPeriod"]["Answer"];
/** The server always answers with every field, though the specification doesn't promise it. */
export type Appointment = Required<Schemas["AppointmentInPeriod"]>;
export type Patient = Schemas["AppointmentPeriodPatient"];
export type Block = Required<NonNullable<Period["Schedules"]>[number]>;
export type Operatory = ListRows["Operatories"];
export type Provider = ListRows["Providers"];

/** What the book needs of the practice's lists. */
export const bookLists = [
  "ApptViews",
  "ApptViewItems",
  "ApptFieldDefs",
  "PatFieldDefs",
  "Operatories",
  "Providers",
  "Employees",
  "Carriers",
  "Defs",
  "Prefs",
] as const;
export type BookLists = Lists<(typeof bookLists)[number]>;

/** The time of day in minutes: of "2026-12-31T08:30:00-08:00", or of "08:30:00". Hours may go on past 24. */
export function minutesOf(time: string | null | undefined): number {
  const found = /(?:^|T)(\d+):(\d\d)/.exec(time ?? "");
  return found ? Number(found[1]) * 60 + Number(found[2]) : 0;
}

/** One letter stands for five minutes. */
export const lengthOf = ({ Pattern }: Pick<Appointment, "Pattern">): number => Pattern.length * 5;

/** 8:05 AM, or 8:05 where it is plain which half of the day is meant. */
export function timeText(minutes: number, { isShort = false } = {}): string {
  const hour = Math.floor(minutes / 60) % 24;
  const time = `${hour % 12 || 12}:${String(minutes % 60).padStart(2, "0")}`;
  return isShort ? time : `${time} ${hour < 12 ? "AM" : "PM"}`;
}

export const isNote = ({ AptStatus }: Appointment): boolean =>
  AptStatus === "PtNote" || AptStatus === "PtNoteCompleted";

/** The program writes midnight, or nothing, where nobody has come yet. */
export const hasTime = (time: string | null): time is string => time !== null && minutesOf(time) > 0;

/** An hour that was typed as 24 or more is none. */
export const isOfDay = (block: Block): boolean => minutesOf(block.StartTime) < 24 * 60;

export const colorOfProvider = (providers: BookLists["Providers"], number: number | null): number =>
  providers.find((one) => one.ProvNum === number)?.ProvColor ?? 0;
