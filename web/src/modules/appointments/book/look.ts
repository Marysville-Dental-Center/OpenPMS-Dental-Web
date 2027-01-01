// SPDX-License-Identifier: AGPL-3.0-or-later
// The colors of an appointment and of its time bar (ControlApptPanel.DrawOneAppt).
import { defsOf } from "../../../app/lists";
import { fromArgb } from "../../../ui/colors";
import { type Appointment, type BookLists, colorOfProvider, hasTime, isNote, lengthOf, minutesOf } from "./answers";
import { steps } from "./hours";
import type { View } from "./view";

/** The practice's colors of the book, by the order in which the program knows them. */
export function bookColors(lists: Pick<BookLists, "Defs">) {
  const defs = defsOf(lists.Defs, "AppointmentColors", { withHidden: true });
  const color = (order: number, otherwise: string) =>
    fromArgb(defs.find((one) => one.ItemOrder === order)?.ItemColor ?? 0) ?? otherwise;
  const white = "#ffffff";
  return {
    open: color(0, white),
    closed: color(1, "#d3d3d3"),
    complete: color(2, white),
    holiday: color(3, "#d3d3d3"),
    blockoutText: color(4, "#000000"),
    note: color(5, white),
    noteCompleted: color(6, white),
  };
}
export type BookColors = ReturnType<typeof bookColors>;

/** Who does it first: the hygienist of a hygiene appointment, else the dentist. */
const providersIn = ({ IsHygiene, ProvNum, ProvHyg }: Appointment) =>
  IsHygiene && ProvHyg ? ([ProvHyg, ProvNum] as const) : !IsHygiene && ProvNum ? ([ProvNum, ProvHyg] as const) : null;

/** `minutes` is now, on the day `day`. */
export function isLate({ AptDateTime, DateTimeArrived }: Appointment, now: { day: string; minutes: number }): boolean {
  if (!AptDateTime) return false;
  if (hasTime(DateTimeArrived)) return Date.parse(DateTimeArrived) > Date.parse(AptDateTime);
  const day = AptDateTime.slice(0, 10);
  return now.day > day || (now.day === day && now.minutes > minutesOf(AptDateTime));
}

/** The color that the practice's view gives it: whose it is, or that it is late, complete, a note, or has one of its own. */
export function colorOf(
  appointment: Appointment,
  { colors, lists, view, late }: { colors: BookColors; lists: BookLists; view: View; late: boolean },
): string {
  const { AptStatus, ColorOverride } = appointment;
  const lateColor = view.facts.find((one) => one.name === "LateColor")?.color;
  if (late && AptStatus === "Scheduled" && lateColor !== undefined) return fromArgb(lateColor) ?? "#000000";
  if (AptStatus === "Complete") return colors.complete;
  if (AptStatus === "PtNoteCompleted") return colors.noteCompleted;
  const own = fromArgb(ColorOverride);
  if (own) return own;
  if (isNote(appointment)) return colors.note;
  const first = providersIn(appointment)?.[0];
  return (first && fromArgb(colorOfProvider(lists.Providers, first))) || "#ffffff";
}

/** The first provider's color: the strip at the left. */
export const stripOf = (appointment: Appointment, lists: BookLists): string =>
  fromArgb(colorOfProvider(lists.Providers, providersIn(appointment)?.[0] ?? 0)) ?? "#8492aa";

export interface Stretch {
  /** In minutes from the beginning of the appointment. */
  from: number;
  to: number;
  color: string;
  /** Beside the first provider's time. */
  isHalf: boolean;
}

/** The time of the providers, in the bar at the left of an appointment. */
export function timeBar(appointment: Appointment, lists: BookLists, step: number): readonly Stretch[] {
  const { Pattern, PatternSecondary } = appointment;
  const length = lengthOf(appointment);
  const providers = providersIn(appointment);
  const [first, second] = [0, 1].map(
    (at) => fromArgb(colorOfProvider(lists.Providers, providers?.[at] ?? 0)) ?? "#ffffff",
  );
  const isUsed = lists.Prefs.some((one) => one.PrefName === "ApptUseSecProvTimeIfEmpty" && one.ValueString === "1");
  const other = appointment.IsHygiene ? appointment.ProvNum : appointment.ProvHyg;
  if (isUsed && other && !/x/i.test(Pattern) && !/x/i.test(PatternSecondary))
    return [
      { from: 0, to: length, color: fromArgb(colorOfProvider(lists.Providers, other)) ?? "#ffffff", isHalf: false },
    ];
  const mine = steps(Pattern, step);
  const theirs = steps(PatternSecondary, step);
  const all: Stretch[] = [];
  const add = (index: number, color: string, isHalf: boolean) => {
    const [from, to] = [index * step, Math.min((index + 1) * step, length)];
    const before = all.find((one) => one.to === from && one.color === color && one.isHalf === isHalf);
    if (before) before.to = to;
    else all.push({ from, to, color, isHalf });
  };
  for (const [index, mark] of mine.entries()) {
    if (mark === "X") add(index, first ?? "", false);
    if (theirs[index] === "X") add(index, second ?? "", mark === "X");
  }
  return all;
}
