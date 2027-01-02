// SPDX-License-Identifier: AGPL-3.0-or-later
// How a planned visit gets its date: the patient books it online from options or at any time, or staff schedule it with what they are to keep to
// (SchedulingReleaseLogic.cs, UserControlSchedulingRelease.cs).
import type { Schemas } from "../../../api/types";
import type { Faults } from "../../../app/form";
import { addDays, type Day, shortDate } from "../../../ui/dates";

export type Release = Schemas["SchedulingRelease"];
type Window = Schemas["SchedulingReleaseWindow"];
export type Weekday = Schemas["SchedulingWeekday"];
export type Urgency = NonNullable<Schemas["SchedulingReleasePreferences"]["Urgency"]>;
export type PartOfDay = NonNullable<Schemas["SchedulingReleasePreferences"]["PartsOfDay"]>[number];
export type Choice = "None" | "Patient" | "AnyTime" | "Staff";

export const weekdays: readonly Weekday[] = [
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
  "Sunday",
];
export const partsOfDay: readonly PartOfDay[] = ["Morning", "Afternoon", "Evening"];
export const urgencies: readonly { value: Urgency; text: string }[] = [
  { value: "Routine", text: "Routine" },
  { value: "Soon", text: "Soon" },
  { value: "Asap", text: "ASAP" },
  { value: "ByDate", text: "By date" },
];
const mostOptions = 50;

/** Days and hours from which the patient chooses. */
export interface Option {
  from: Day | null;
  to: Day | null;
  /** None: every day. */
  days: readonly Weekday[];
  /** In minutes; 24 hours is the end of the day. */
  start: number | null;
  stop: number | null;
}
export interface Draft {
  choice: Choice;
  options: readonly Option[];
  operatories: readonly number[];
  earliest: Day | null;
  latest: Day | null;
  after: number | null;
  least: string;
  most: string;
  notePatient: string;
  noteStaff: string;
  notify: boolean;
  urgency: Urgency;
  parts: readonly PartOfDay[];
  needsAssistant: boolean;
  withRecall: boolean;
}

const minutesOf = (time: string): number => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
const two = (number: number) => String(number).padStart(2, "0");
const timeOf = (minutes: number): string => `${two(Math.floor(minutes / 60))}:${two(minutes % 60)}`;

export const isOpen = ({ State }: Pick<Release, "State">): boolean => ["Exhausted", "Waiting", "Open"].includes(State);

/** The one that counts for the visit: an open one, else the newest that was booked or has expired. A withdrawn one is none. */
export function shownOf(all: readonly Release[]): Release | undefined {
  const newest = all.toSorted((one, other) => other.DateTimeCreated.localeCompare(one.DateTimeCreated));
  return newest.find(isOpen) ?? newest.find(({ State }) => State === "Booked" || State === "Expired");
}

/** Soon and ASAP are the appointment's ASAP: it is one thing. */
export const isAsap = (urgency: Urgency | undefined): boolean => urgency === "Soon" || urgency === "Asap";
export const urgencyAfter = (asap: boolean, urgency: Urgency = "Routine"): Urgency =>
  asap === isAsap(urgency) ? urgency : asap ? "Asap" : "Routine";

/** `asap`: as it is at the appointment, which counts for a release to staff. */
export function draftOf(release: Release | undefined, asap: boolean): Draft {
  // A new one can be made after one that was booked or has expired.
  const open = release && isOpen(release) ? release : undefined;
  const wishes = open?.Preferences ?? {};
  return {
    choice: !open ? "None" : open.Mode === "StaffSchedule" ? "Staff" : open.AnyTime ? "AnyTime" : "Patient",
    options: (open?.Windows ?? []).map(({ DateFrom, DateTo, Days, Start, End }) => ({
      from: DateFrom,
      to: DateTo,
      days: Days ?? [],
      start: minutesOf(Start),
      stop: minutesOf(End),
    })),
    operatories: open?.OperatoryNums ?? [],
    earliest: open?.DateEarliest ?? null,
    latest: open?.DateLatest ?? null,
    after: open?.After?.AptNum ?? null,
    least: String(open?.After?.MinDays ?? 0),
    most: open?.After?.MaxDays == null ? "" : String(open.After.MaxDays),
    notePatient: open?.NotePatient ?? "",
    noteStaff: open?.NoteStaff ?? "",
    // A change tells the patient only when somebody wants it so.
    notify: !open,
    urgency: urgencyAfter(asap, wishes.Urgency),
    parts: wishes.PartsOfDay ?? [],
    needsAssistant: wishes.NeedsAssistant ?? false,
    withRecall: wishes.WithNextRecall ?? false,
  };
}

/** Three weeks from tomorrow, in the usual hours. */
export const newOption = (today: Day): Option => ({
  from: addDays(today, 1),
  to: addDays(today, 21),
  days: [],
  start: 8 * 60,
  stop: 17 * 60,
});

export function optionFault({ from, to, start, stop }: Option): string | null {
  if (!from || !to) return "Enter the first and the last day.";
  if (to < from) return "The last day is before the first.";
  if (start === null || stop === null) return "Enter when it begins and ends.";
  return stop <= start ? "The end is not after the start." : null;
}

const daysIn = (text: string): number | null => (/^\d{1,4}$/.test(text.trim()) ? Number(text) : null);

/**
 * `stored`: as the release is that these fields change. The server takes an empty day and an empty list of operatories for a new one alone, where it finds its
 * own; of one that is there the old ones would stay, so the page doesn't say "saved".
 */
export function faultsOf(mine: Draft, today: Day, stored?: Draft): Faults<Draft> {
  const { choice, options, earliest, latest, after, least, most } = mine;
  if (choice === "None") return {};
  const isForPatient = choice !== "Staff";
  const at = options.findIndex((one) => optionFault(one) !== null);
  const wrong = options[at];
  return {
    ...(isForPatient && { earliest: stored?.earliest && !earliest ? "Enter a date." : null }),
    ...(choice === "Patient" && {
      operatories: stored?.operatories.length && mine.operatories.length === 0 ? "Choose an operatory." : null,
    }),
    latest:
      stored?.latest && !latest
        ? "Enter a date."
        : latest && latest < today
          ? "The latest date has passed."
          : isForPatient && latest && earliest && latest < earliest
            ? "The latest date is before the earliest date."
            : null,
    ...(isForPatient &&
      after && {
        least: daysIn(least) === null ? "Enter a number of days." : null,
        most:
          most.trim() === ""
            ? null
            : daysIn(most) === null
              ? "Enter a number of days, or nothing."
              : Number(most) < Number(least)
                ? "The most days after the other visit are fewer than the least."
                : null,
      }),
    ...(choice === "Patient" && {
      options:
        options.length > mostOptions
          ? `At most ${mostOptions} options.`
          : wrong
            ? `Option ${at + 1}: ${optionFault(wrong)}`
            : null,
    }),
    notePatient: mine.notePatient.length > 500 ? "500 letters at most." : null,
    noteStaff: mine.noteStaff.length > 1000 ? "1000 letters at most." : null,
  };
}

const windowsOf = (options: readonly Option[]): Window[] =>
  options.map(({ from, to, days, start, stop }) => ({
    DateFrom: from ?? "",
    DateTo: to ?? "",
    ...(days.length > 0 && days.length < 7 && { Days: weekdays.filter((one) => days.includes(one)) }),
    Start: timeOf(start ?? 0),
    End: timeOf(stop ?? 0),
  }));
const sequenceOf = ({ after, least, most }: Draft): Schemas["SchedulingReleaseSequence"] | null =>
  after ? { AptNum: after, MinDays: Number(least) || 0, MaxDays: most.trim() === "" ? null : Number(most) } : null;
export const wishesOf = (mine: Draft): Schemas["SchedulingReleasePreferences"] => ({
  Urgency: mine.urgency,
  PartsOfDay: [...mine.parts],
  NeedsAssistant: mine.needsAssistant,
  WithNextRecall: mine.withRecall,
});

/** What is left empty isn't sent: then the provider's own defaults count, or the practice's. */
export function createdBy(mine: Draft, PlannedAptNum: number): Schemas["SchedulingReleaseCreate"] {
  const common = {
    PlannedAptNum,
    ...(mine.latest && { DateLatest: mine.latest }),
    ...(mine.noteStaff && { NoteStaff: mine.noteStaff }),
    Notify: mine.notify,
  };
  if (mine.choice === "Staff") return { ...common, Mode: "StaffSchedule", Preferences: wishesOf(mine) };
  const After = sequenceOf(mine);
  return {
    ...common,
    Mode: "SelfSchedule",
    ...(mine.choice === "AnyTime" && { AnyTime: true }),
    ...(mine.choice === "Patient" && mine.operatories.length > 0 && { OperatoryNums: [...mine.operatories] }),
    ...(mine.choice === "Patient" && mine.options.length > 0 && { Windows: windowsOf(mine.options) }),
    ...(mine.earliest && { DateEarliest: mine.earliest }),
    ...(After && { After }),
    ...(mine.notePatient && { NotePatient: mine.notePatient }),
  };
}

/** Only what was changed. Null: nothing was. Whom it is for can't be changed so: then it is withdrawn, and another one is made. */
export function updatedBy(mine: Draft, before: Draft): Schemas["SchedulingReleaseUpdate"] | null {
  const isOther = (...names: (keyof Draft)[]) =>
    names.some((name) => JSON.stringify(mine[name]) !== JSON.stringify(before[name]));
  const isStaff = mine.choice === "Staff";
  const Body: Schemas["SchedulingReleaseUpdate"] = {
    ...(mine.latest && isOther("latest") && { DateLatest: mine.latest }),
    ...(isOther("noteStaff") && { NoteStaff: mine.noteStaff || null }),
    ...(isStaff && isOther("urgency", "parts", "needsAssistant", "withRecall") && { Preferences: wishesOf(mine) }),
    ...(!isStaff && {
      ...(isOther("choice") && { AnyTime: mine.choice === "AnyTime" }),
      // An empty list would be refused, and doesn't come so far (`faultsOf`).
      ...(mine.choice === "Patient" &&
        mine.operatories.length > 0 &&
        isOther("operatories") && { OperatoryNums: [...mine.operatories] }),
      ...(mine.choice === "Patient" && isOther("options") && { Windows: windowsOf(mine.options) }),
      ...(mine.earliest && isOther("earliest") && { DateEarliest: mine.earliest }),
      ...(isOther("after", "least", "most") && { After: sequenceOf(mine) }),
      ...(isOther("notePatient") && { NotePatient: mine.notePatient || null }),
    }),
  };
  return Object.keys(Body).length > 0 ? { ...Body, Notify: mine.notify } : null;
}

const needs = { SavedPlan: "a saved plan", Signature: "signature", PriorVisit: "prior visit" } as const;
const and = (words: readonly string[]) =>
  words.length < 2 ? words.join("") : `${words.slice(0, -1).join(", ")} and ${words.at(-1)}`;

/** "Online until 01/30/2027", "Waiting for signature", "Staff - ASAP". `booked`: the day for which it was booked, where that is known. */
export function stateText(
  release: Pick<Release, "State" | "WaitingFor" | "Mode" | "Preferences" | "DateLatest" | "RuleName"> | undefined,
  booked?: Day | null,
): string {
  if (!release || release.State === "Withdrawn") return "";
  const { State, WaitingFor, Mode, Preferences, DateLatest, RuleName } = release;
  const waits = (["SavedPlan", "Signature", "PriorVisit"] as const).filter((one) => WaitingFor.includes(one));
  const text = {
    Waiting: `Waiting for ${and(waits.length > 0 ? waits.map((one) => needs[one]) : ["signature"])}`,
    Exhausted: "Options all taken",
    Booked: booked ? `Booked ${shortDate(booked)}` : "Booked",
    Expired: `Expired ${shortDate(DateLatest)}`,
    Open:
      Mode === "StaffSchedule"
        ? `Staff - ${urgencies.find(({ value }) => value === (Preferences?.Urgency ?? "Routine"))?.text}`
        : `Online until ${shortDate(DateLatest)}`,
  }[State];
  return RuleName ? `Auto: ${RuleName}, ${text[0]?.toLowerCase()}${text.slice(1)}` : text;
}

export function previewText({
  Count,
  WaitingFor,
}: Pick<Schemas["SchedulingReleasePreview"], "Count" | "WaitingFor">): string {
  const times =
    Count === 0
      ? "No open times in the next 3 weeks: give more options or a later date."
      : `${Count} open ${Count === 1 ? "time" : "times"} in the next 3 weeks.`;
  const waits = [
    WaitingFor.includes("Signature") && "the treatment plan is signed",
    WaitingFor.includes("PriorVisit") && "the prior visit is scheduled",
  ].filter((one) => one !== false);
  return waits.length > 0 ? `${times} The patient can book once ${and(waits)}.` : times;
}
