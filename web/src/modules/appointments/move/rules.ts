// SPDX-License-Identifier: AGPL-3.0-or-later
// What a move brings with it, as the Windows app works it out before it saves: the provider of the new place, the length for that provider,
// and the time the patient is asked to arrive (ControlAppt.cs, Schedules.cs, Appointments.cs). All else is checked by the API.
import type { ListRows, Lists } from "../../../app/lists";
import { isPrefOn, prefOf } from "../../../app/lists";
import {
  type Appointment,
  type Block,
  type BookLists,
  isNote,
  minutesOf,
  type Operatory,
  type Patient,
} from "../book/answers";

/** The longest that one can make an appointment, in minutes. */
export const longest = 390;
const wholeDay = 24 * 60;

/** Who sees patients at this place: who is scheduled in this operatory at this time, otherwise whom it belongs to. */
export function assignedTo(
  { OperatoryNum, ProvDentist, ProvHygienist }: Operatory,
  blocks: readonly Block[],
  providers: BookLists["Providers"],
  minutes: number,
  isSecondary: boolean,
): number | null {
  const isSecond = (number: number | null) => providers.find((one) => one.ProvNum === number)?.IsSecondary === true;
  const block = blocks.find(
    (one) =>
      one.SchedType === "Provider" &&
      one.OperatoryNums.includes(OperatoryNum) &&
      isSecond(one.ProvNum) === isSecondary &&
      minutesOf(one.StartTime) <= minutes &&
      minutesOf(one.StopTime) > minutes,
  );
  return (block ? block.ProvNum : isSecondary ? ProvHygienist : ProvDentist) || null;
}

/** The steps of the practice, in which the codes have their time, in the five minutes of an appointment. */
const inFives = (pattern: string, step: number) => [...pattern].map((one) => one.repeat(step / 5)).join("") || "/";

const withoutProcedures = (prefs: BookLists["Prefs"]): string => {
  const length = Number(prefOf(prefs, "AppointmentWithoutProcsDefaultLength"));
  return "/".repeat(length > 0 ? Math.floor(length / 5) : 6);
};

/** What the length depends on: the time of each code, for some providers their own. */
export type TimeLists = Lists<"ProcedureCodes" | "ProcCodeNotes">;

/**
 * The length for these providers: all their time added up, and around it the longest time that one of the procedures has before and after.
 */
export function patternFor(
  codes: readonly number[],
  { ProvNum, ProvHyg }: { ProvNum: number | null; ProvHyg: number | null },
  { ProcedureCodes, ProcCodeNotes }: TimeLists,
  prefs: BookLists["Prefs"],
  step: number,
): string {
  if (codes.length === 0) return withoutProcedures(prefs);
  let [before, work, after] = ["", "", ""];
  for (const number of codes) {
    const code: ListRows["ProcedureCodes"] | undefined = ProcedureCodes.find((one) => one.CodeNum === number);
    const provider = code?.IsHygiene ? ProvHyg : ProvNum;
    const own = ProcCodeNotes.find((one) => one.CodeNum === number && one.ProvNum === provider);
    const pattern = ((own ? own.ProcTime : code?.ProcTime) ?? "").toUpperCase();
    const start = /^\/*/.exec(pattern)?.[0] ?? "";
    const end = pattern.includes("X") ? (/\/*$/.exec(pattern)?.[0] ?? "") : "";
    if (start.length > before.length) before = start;
    if (end.length > after.length) after = end;
    work += pattern.slice(start.length, pattern.length - end.length);
  }
  return inFives((before + work + after).slice(0, 39), step);
}

/** Longer or shorter: cut at the end, or filled with time that needs no provider. */
export function patternOfLength(pattern: string, minutes: number, step: number): string {
  const length = Math.min(Math.max(minutes, step), longest) / 5;
  return pattern.slice(0, length).padEnd(length, "/");
}

/** A start at which it ends on the same day, on a step. */
export function startWithin(minutes: number, length: number, step: number): number {
  const last = Math.ceil((wholeDay - length) / step) * step - step;
  return Math.max(0, Math.min(Math.round(minutes / step) * step, last));
}

/** At least one step, at most what the program allows an appointment, and never into the next day. */
export const lengthWithin = (length: number, start: number, step: number, most = longest): number =>
  Math.max(step, Math.min(length, most, wholeDay - step - start));

/** "2027-01-12T09:20:00-08:00": another time of the same day, which has the same distance from Greenwich. */
export function atTime(time: string, minutes: number): string {
  const two = (number: number) => String(number).padStart(2, "0");
  return `${time.slice(0, 11)}${two(Math.floor(minutes / 60))}:${two(minutes % 60)}:00${time.slice(19).replace(/^\.\d+/, "")}`;
}

export interface Brings {
  /** Nothing: it stays as it is. `time: null` takes an old one away. */
  arrival?: { minutes: number; time: number | null; isAsked: boolean };
  /** `null`: nobody any more. Left out: as before. */
  providers?: { ProvNum?: number; ProvHyg?: number | null; isAsked: boolean; isUsual: boolean };
}

/** What a place brings with it. */
export function broughtBy(
  appointment: Appointment,
  patient: Pick<Patient, "AskToArriveEarly"> | undefined,
  place: { operatory: Operatory; start: number },
  blocks: readonly Block[],
  lists: Pick<BookLists, "Providers" | "Prefs">,
): Brings {
  const brings: Brings = {};
  if (isNote(appointment)) return brings;
  const was = minutesOf(appointment.AptDateTime);
  if (place.start !== was) {
    const early = patient?.AskToArriveEarly ?? 0;
    const asked = appointment.DateTimeAskedToArrive;
    const before = asked ? was - minutesOf(asked) : 0;
    if (early > 0) brings.arrival = { minutes: early, time: place.start - early, isAsked: false };
    else if (asked && before > 0) brings.arrival = { minutes: before, time: place.start - before, isAsked: true };
    else if (asked) brings.arrival = { minutes: 0, time: null, isAsked: false };
    // Before midnight nobody is asked to come.
    if (brings.arrival?.time !== null && (brings.arrival?.time ?? 0) < 0) delete brings.arrival;
  }

  const how = Number(prefOf(lists.Prefs, "ApptModuleProviderPrompt")) || 0;
  const dentist = assignedTo(place.operatory, blocks, lists.Providers, place.start, false);
  const second = assignedTo(place.operatory, blocks, lists.Providers, place.start, true);
  const isOther = (dentist && dentist !== appointment.ProvNum) || (second && second !== appointment.ProvHyg);
  if (isOther && how !== 3) {
    const takesAway = isPrefOn(lists.Prefs, "ApptSecondaryProviderConsiderOpOnly");
    brings.providers = {
      ...(dentist && dentist !== appointment.ProvNum && { ProvNum: dentist }),
      ...((second || takesAway) && second !== (appointment.ProvHyg || null) && { ProvHyg: second }),
      isAsked: how < 2,
      isUsual: how !== 1,
    };
  }
  return brings;
}

/** Whether it is still where it was when somebody took hold of it. */
export const isWhereItWas = (now: Appointment | undefined, before: Appointment): now is Appointment =>
  now !== undefined &&
  (["AptStatus", "AptDateTime", "Op", "ProvNum", "ProvHyg", "Pattern", "Confirmed"] as const).every(
    (name) => now[name] === before[name],
  );
