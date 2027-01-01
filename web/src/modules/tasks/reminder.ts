// SPDX-License-Identifier: AGPL-3.0-or-later
// A reminder: a task that is new again at its time, once or again and again (FormTaskEdit.cs, TaskReminderCatchUp.cs).
import type { Schemas } from "../../api/types";
import type { Task } from "./answers";

export type Flag = Schemas["TaskReminderType"];
export type Repeat = "Once" | "Daily" | "Weekly" | "Monthly" | "Yearly";

export const weekdays = [
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
  "Sunday",
] as const satisfies readonly Flag[];
export type Weekday = (typeof weekdays)[number];

/** Practices with the older repeating lists have no reminders. */
export const isReminder = ({ ReminderGroupId, ReminderType = [] }: Task, usesRepeating: boolean): boolean =>
  !usesRepeating && Boolean(ReminderGroupId) && ReminderType.some((one) => one !== "NoReminder");

/** Both with the practice's offset, which changes twice a year. */
export const isAfter = (time: string | null | undefined, other: string): boolean =>
  Boolean(time) && Date.parse(time ?? "") > Date.parse(other);

export interface Reminding {
  repeat: Repeat;
  /** Every so many days, weeks, months, years, as typed. */
  every: string;
  days: readonly Weekday[];
}

const repeats: readonly Repeat[] = ["Once", "Daily", "Weekly", "Monthly", "Yearly"];

/** Null when it is none. */
export function remindingOf({ ReminderType = [], ReminderFrequency = 0 }: Task): Reminding | null {
  const repeat = repeats.find((one) => ReminderType.includes(one));
  if (!repeat) return null;
  return {
    repeat,
    every: String(ReminderFrequency || 1),
    days: weekdays.filter((one) => ReminderType.includes(one)),
  };
}

export const units: Record<Exclude<Repeat, "Once">, string> = {
  Daily: "day(s)",
  Weekly: "week(s)",
  Monthly: "month(s)",
  Yearly: "year(s)",
};

export function remindingFault({ repeat, every, days }: Reminding): string | null {
  if (repeat === "Once") return null;
  if (!/^\d{1,9}$/.test(every.trim()) || Number(every) < 1) return "Reminder frequency must be a positive number.";
  if (repeat === "Weekly" && days.length === 0)
    return "Since the weekly reminder repeat option is selected, at least one day option must be chosen.";
  return null;
}

/** As it is saved. The days count only for a weekly one. */
export const remindingBody = (reminding: Reminding | null): { ReminderType: Flag[]; ReminderFrequency: number } =>
  reminding
    ? {
        ReminderType: [
          reminding.repeat,
          ...(reminding.repeat === "Weekly" ? weekdays.filter((one) => reminding.days.includes(one)) : []),
        ],
        ReminderFrequency: reminding.repeat === "Once" ? 0 : Number(reminding.every),
      }
    : { ReminderType: [], ReminderFrequency: 0 };
