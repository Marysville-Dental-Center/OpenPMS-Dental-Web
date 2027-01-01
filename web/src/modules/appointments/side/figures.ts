// SPDX-License-Identifier: AGPL-3.0-or-later
// What stands beside the day: who waits, the figures, who works (ControlAppt.FillWaitingRoom, FillLab, FillProduction, FillProvSched of the
// Windows app).
import { isPrefOn, prefOf } from "../../../app/lists";
import { type Appointment, type BookLists, isNote, minutesOf, type Period } from "../book/answers";
import type { View } from "../book/view";

export interface Waiting {
  AptNum: number;
  PatNum: number;
  name: string;
  operatory: number | null;
  /** When the appointment begins, and since when they wait, in minutes of the day. */
  at: number;
  since: number;
}

type Row = NonNullable<Period["WaitingRoom"]>[number];

/** The name as the view has it for the waiting room, whose list others may see. Without a view the whole name. */
function nameFor({ LName, FName, Preferred }: Row, how: string | undefined): string {
  if (how === "First") return FName;
  if (how === "FirstLastI") return `${FName}, ${LName.slice(0, 1)}`;
  if (how === "LastFirst") return `${LName}, ${FName}`;
  return [LName, [Preferred && `'${Preferred}'`, FName].filter(Boolean).join(" ")].filter(Boolean).join(", ");
}

/** Who has arrived and isn't seated, the longest first. With `WaitingRoomFilterByView` only those of the view's operatories. */
export function waitingOf(rows: readonly Row[], view: View, lists: Pick<BookLists, "Prefs" | "ApptViews">): Waiting[] {
  const how = lists.ApptViews.find((one) => one.ApptViewNum === view.number)?.WaitingRmName;
  const isOfView = isPrefOn(lists.Prefs, "WaitingRoomFilterByView");
  return rows
    .filter((one) => !isOfView || view.operatories.some(({ OperatoryNum }) => OperatoryNum === one.Op))
    .map((one) => ({
      AptNum: one.AptNum,
      PatNum: one.PatNum,
      name: nameFor(one, how),
      operatory: one.Op,
      at: minutesOf(one.AptDateTime),
      since: minutesOf(one.DateTimeArrived),
    }))
    .toSorted((one, other) => one.since - other.since);
}

/** After so many minutes the practice wants to see it. 0 is never. */
export const isLong = (minutes: number, lists: Pick<BookLists, "Prefs">): boolean => {
  const most = Number(prefOf(lists.Prefs, "WaitingRoomAlertTime")) || 0;
  return most > 0 && minutes >= most;
};

const counts = (one: Appointment) =>
  one.AptStatus !== "Planned" && one.AptStatus !== "Broken" && one.AptStatus !== "UnschedList" && !isNote(one);

/**
 * The production of the days shown, by the view's providers (a hygiene appointment by its hygienist), or by its operatories where the
 * practice wants that. `null` where the view doesn't show production at all.
 */
export function productionOf(
  appointments: readonly Appointment[],
  view: View,
  lists: Pick<BookLists, "Prefs">,
): { gross: number; net: number } | null {
  if (!view.facts.some((one) => one.name === "Production" || one.name === "NetProduction")) return null;
  const byOperatory = isPrefOn(lists.Prefs, "ApptModuleProductionUsesOps");
  const isIn = (one: Appointment) =>
    byOperatory
      ? view.operatories.some(({ OperatoryNum }) => OperatoryNum === one.Op)
      : view.providers.some(({ ProvNum }) => ProvNum === ((one.IsHygiene && one.ProvHyg) || one.ProvNum));
  // In cents, so that the sum is not off by one.
  let gross = 0;
  let net = 0;
  for (const one of appointments) {
    if (!counts(one) || !isIn(one)) continue;
    gross += Math.round(one.Production * 100);
    net += Math.round(one.NetProduction * 100);
  }
  return { gross: gross / 100, net: net / 100 };
}

/** How many real appointments stand in the view's operatories, and how many of them have the practice's first status: not confirmed. */
export function countsOf(appointments: readonly Appointment[], view: View, unconfirmed: number | undefined) {
  const shown = appointments.filter(
    (one) => counts(one) && view.operatories.some(({ OperatoryNum }) => OperatoryNum === one.Op),
  );
  return { booked: shown.length, unconfirmed: shown.filter((one) => one.Confirmed === unconfirmed).length };
}

/** Cases of the laboratory that aren't back, in the view's operatories. Null: the day has none at all. */
export function labOut(rows: Period["LabCases"], view: View): number | null {
  const own = (rows ?? []).filter((row) =>
    view.operatories.some(({ OperatoryNum }) => OperatoryNum === row.OperatoryNum),
  );
  return own.length === 0 ? null : own.reduce((sum, row) => sum + row.NotReceived, 0);
}

export interface Hours {
  key: string;
  /** "8 – 5": those with the same hours stand together. */
  time: string;
  names: readonly string[];
  note: string;
}

const short = (time: string): string => {
  const minutes = minutesOf(time);
  const hour = Math.floor(minutes / 60) % 24;
  return `${hour % 12 || 12}${minutes % 60 ? `:${String(minutes % 60).padStart(2, "0")}` : ""}`;
};

/** Who works, with the hours of each: "8 – 12, 1 – 5". Only the break between two stretches that touch falls away. */
export function hoursOf(
  rows: readonly NonNullable<Period["Providers"]>[number][],
  nameOf: (row: NonNullable<Period["Providers"]>[number]) => string,
): Hours[] {
  const people = new Map<string, { time: string; note: string }>();
  for (const row of rows.toSorted((one, other) => minutesOf(one.StartTime) - minutesOf(other.StartTime))) {
    const name = nameOf(row);
    if (!name) continue;
    const before = people.get(name);
    const time =
      minutesOf(row.StopTime) > minutesOf(row.StartTime) ? `${short(row.StartTime)} – ${short(row.StopTime)}` : "";
    people.set(name, {
      time: [before?.time, time].filter(Boolean).join(", "),
      note: [before?.note, row.Note].filter(Boolean).join("; "),
    });
  }
  const groups = new Map<string, Hours & { names: string[] }>();
  for (const [name, { time, note }] of people) {
    const key = `${time} ${note}`;
    const group = groups.get(key) ?? { key, time, note, names: [] };
    group.names.push(name);
    groups.set(key, group);
  }
  return [...groups.values()];
}
