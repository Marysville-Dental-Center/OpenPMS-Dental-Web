// SPDX-License-Identifier: AGPL-3.0-or-later
// The search for a time, from what stands in the panel (ControlAppt.DoSearch, FormApptSearchAdvanced.cs).
import type { Schemas } from "../../../api/types";
import { type Lists, prefOf } from "../../../app/lists";
import { addDays, type Day } from "../../../ui/dates";

export type When = "any" | "morning" | "afternoon" | "after3" | "own";
export const whens = [
  { value: "any", text: "Any" },
  { value: "morning", text: "AM" },
  { value: "afternoon", text: "PM" },
  { value: "after3", text: "After 3" },
] as const;

export interface Wishes {
  providers: ReadonlySet<number>;
  from: Day;
  /** Nothing: two years on, as before. */
  to: Day | null;
  /** The first and the last time to begin, in minutes. */
  after: number | null;
  before: number | null;
  /** None: those that the appointment's type is meant for. */
  blockouts: ReadonlySet<number>;
  /** 0: the operatories of the clinic, or all. */
  view: number;
}

const noon = 12 * 60;
export const timesOf: Readonly<Record<Exclude<When, "own">, Pick<Wishes, "after" | "before">>> = {
  any: { after: null, before: null },
  morning: { after: null, before: noon - 5 },
  afternoon: { after: noon, before: null },
  after3: { after: 15 * 60, before: null },
};
export const whenOf = ({ after, before }: Pick<Wishes, "after" | "before">): When =>
  whens.find(({ value }) => timesOf[value].after === after && timesOf[value].before === before)?.value ?? "own";

/** The days that one answer may have. */
export const daysAtOnce = 10;
const farthest = 730;
/** More the API refuses in one question. */
const most = 1100;

/** Why there is nothing to look for yet. */
export function missingFor({ providers, blockouts, from, to }: Wishes): string | null {
  if (providers.size === 0 && blockouts.size === 0) return "Please pick a provider or blockout type.";
  if (to !== null && to < from) return "The last day is before the first.";
  if (to !== null && to > addDays(from, most))
    return "The search looks at 1,100 days at most. Please choose a shorter time.";
  return null;
}

const text = (minutes: number) =>
  `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;

/** `from`: with More, the day after the last one that was looked at. */
export function searchFor(
  { AptNum, ClinicNum }: { AptNum: number; ClinicNum: number | null },
  wishes: Wishes,
  from: Day,
  { Prefs }: Lists<"Prefs">,
): Schemas["AppointmentOpeningSearch"] {
  const { providers, to, after, before, blockouts, view } = wishes;
  return {
    AptNum,
    DateFrom: from,
    DateTo: to ?? addDays(wishes.from, farthest),
    MaxResults: daysAtOnce,
    ...(providers.size > 0 && { ProvNums: [...providers] }),
    ...(blockouts.size > 0 ? { BlockoutTypes: [...blockouts] } : { ByAppointmentType: true }),
    ...(after !== null && { StartsAfter: text(after) }),
    ...(before !== null && { StartsBefore: text(before) }),
    // With clinics one of the two has to be said.
    ...(view > 0 ? { ApptViewNum: view } : prefOf(Prefs, "EasyNoClinics") === "0" && { ClinicNums: [ClinicNum ?? 0] }),
  };
}
