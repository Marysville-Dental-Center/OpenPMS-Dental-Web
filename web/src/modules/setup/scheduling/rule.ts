// SPDX-License-Identifier: AGPL-3.0-or-later
// A rule set for booking online while it is changed (SchedulingRuleLogic.cs, SchedulingReleaseRulesLogic.cs): what it has, what is wrong, and what
// is saved. Lengths, times and numbers stand as they are typed.
import type { Operations, Schemas } from "../../../api/types";
import {
  lengthFrom,
  lengthOf,
  lengthTo,
  readBreaks,
  readCodes,
  readTimes,
  showBreaks,
  showDays,
  showTimes,
  timeOfDay,
  timeTo,
  type Weekday,
  weekdays,
  wholeOf,
} from "./typed";

export type Rule = Schemas["SchedulingRule"];
export type Audience = Schemas["SchedulingAudience"];
type Body = Operations["createSchedulingRule"]["Body"];

export const audiences: readonly { value: Audience; text: string }[] = [
  { value: "ExistingPatient", text: "Existing patients" },
  { value: "NewPatient", text: "New patients" },
  { value: "Link", text: "Links in messages" },
  { value: "Staff", text: "Staff" },
];
export const allAudiences = audiences.map(({ value }) => value);

export const sections = [
  "General",
  "Visit types",
  "Hours",
  "Booking",
  "Statuses",
  "Cancellation",
  "Requests and waitlist",
  "Staff tasks",
  "Releases",
] as const;
export type Section = (typeof sections)[number];

export interface Visit {
  key: number;
  type: number;
  label: string;
  description: string;
  who: readonly Audience[];
  mode: "Book" | "Request" | "Both";
  /** `null`: all of the rule set's, or any provider. */
  operatories: readonly number[] | null;
  providers: readonly number[] | null;
  isFirst: boolean;
}
export interface Day {
  isOpen: boolean;
  open: string;
  close: string;
  latest: string;
  breaks: string;
}
export interface Reason {
  key: number;
  reason: string;
  type: number;
  needsProcedures: boolean;
}
export interface AutoRule {
  key: number;
  name: string;
  isOn: boolean;
  codes: string;
  mode: "SelfSchedule" | "StaffSchedule";
  hasPreset: boolean;
  times: string;
  latestDays: string;
  minutes: string;
  urgency: NonNullable<Schemas["SchedulingReleasePreferences"]["Urgency"]>;
  parts: readonly ("Morning" | "Afternoon" | "Evening")[];
  withRecall: boolean;
  needsAssistant: boolean;
}

export const statusKinds = [
  ["ExistingPatient", "Booked by an existing patient"],
  ["NewPatient", "Booked by a new patient"],
  ["Link", "Booked from a link in a message"],
  ["Staff", "Booked by staff"],
  ["Confirmed", "When a patient confirms"],
] as const;
export const taskKinds = [
  ["Booked", "Books a time"],
  ["Cancelled", "Cancels"],
  ["BookedFromLink", "Books from a link in a message"],
  ["WaitlistJoined", "Asks for an earlier time"],
  ["BookedFromRelease", "Books a visit a provider released"],
] as const;
export const listKinds = [
  ["NewPatientBooked", "A new patient books"],
  ["Booked", "A patient books"],
  ["BookedFromLink", "Books from a link"],
  ["Cancelled", "Cancels"],
  ["WaitlistJoined", "Asks for an earlier time"],
  ["BookedFromRelease", "Books a released visit"],
] as const;
type Statuses = Readonly<Record<(typeof statusKinds)[number][0], number | null>>;
type Tasks = Readonly<Record<(typeof taskKinds)[number][0], boolean>>;
type Lists = Readonly<Record<(typeof listKinds)[number][0], number | null>>;

export interface Draft {
  name: string;
  isOn: boolean;
  clinic: number | null;
  who: readonly Audience[];
  operatories: readonly number[];
  /** `null`: only the booked one blocks a time. */
  busy: readonly number[] | null;
  /** `null`: every blockout. */
  blockouts: readonly number[] | null;
  visits: readonly Visit[];
  days: Readonly<Record<Weekday, Day>>;
  step: string;
  notice: string;
  daysAhead: string;
  mostHeld: string;
  isPacked: boolean;
  gapFrom: string;
  gapTo: string;
  onlyAtWalls: boolean;
  statuses: Statuses;
  mayCancel: boolean;
  /** `null`: the practice's broken appointment interval. */
  window: string | null;
  isExempt: boolean;
  movingIsLate: boolean;
  feeCode: string;
  feeMode: "PerHourOfVisit" | "Flat";
  recordsOnTime: boolean;
  requestList: number | null;
  requestPriority: number | null;
  requestLength: string;
  recallHold: string;
  reasons: readonly Reason[];
  hasWaitlist: boolean;
  daysOut: string;
  tasks: Tasks;
  taskList: number | null;
  taskLists: Lists;
  releases: boolean;
  releaseDays: string;
  soonDays: string;
  reopens: boolean;
  tellsStaffSchedule: boolean;
  tellsSignature: boolean;
  tasksExpired: boolean;
  exhaustedList: number | null;
  autoRules: readonly AutoRule[];
}

const noTasks: Tasks = {
  Booked: false,
  Cancelled: false,
  BookedFromLink: false,
  WaitlistJoined: false,
  BookedFromRelease: false,
};
const all = <Name extends string, Value>(
  names: readonly (readonly [Name, string])[],
  valueAt: (name: Name) => Value,
): Readonly<Record<Name, Value>> =>
  Object.fromEntries(names.map(([name]) => [name, valueAt(name)])) as Record<Name, Value>;

/** Without a rule set: what a new one starts with. */
export function draftOf(rule: Rule | null): Draft {
  const { Packing, Confirmation, Cancellation, Requests, Waitlist, StaffTasks, Releases } = rule ?? {};
  const dayOf = (Day: Weekday, at: number): Day => {
    const own = rule?.Days.find((one) => one.Day === Day);
    const isUsual = !rule && at < 5;
    return {
      isOpen: own !== undefined || isUsual,
      open: own?.Open ?? (isUsual ? "08:00" : ""),
      close: own?.Close ?? (isUsual ? "17:00" : ""),
      latest: own?.LatestStart ?? "",
      breaks: showBreaks(own?.Breaks),
    };
  };
  return {
    name: rule?.Name ?? "",
    isOn: rule?.IsEnabled ?? true,
    clinic: rule?.ClinicNum ?? null,
    who: rule?.Audiences ?? allAudiences,
    operatories: rule?.OperatoryNums ?? [],
    busy: rule?.BusyOperatoryNums ?? null,
    blockouts: rule?.BlockingBlockoutTypes ?? null,
    visits: (rule?.VisitTypes ?? []).map((one, key) => ({
      key,
      type: one.AppointmentTypeNum,
      label: one.Label ?? "",
      description: one.Description ?? "",
      who: one.Audiences,
      mode: one.Mode,
      operatories: one.OperatoryNums ?? null,
      providers: one.ProvNums ?? null,
      isFirst: one.IsDefault ?? false,
    })),
    days: Object.fromEntries(weekdays.map((day, at) => [day, dayOf(day, at)])) as Record<Weekday, Day>,
    step: lengthFrom(rule?.SlotStep, "0:30"),
    notice: lengthFrom(rule?.LeadTime, "1:00"),
    daysAhead: String(rule?.MaxDaysAhead ?? 90),
    mostHeld: String(rule?.MaxFutureAppointments ?? ""),
    isPacked: Packing?.Enabled ?? false,
    gapFrom: lengthFrom(Packing?.MaxDeadAir, "0:30"),
    gapTo: lengthFrom(Packing?.MinUsableGap, "1:00"),
    onlyAtWalls: Packing?.EmptyDayWallsOnly ?? false,
    statuses: all(statusKinds, (name) => Confirmation?.[name] ?? null),
    mayCancel: Cancellation?.PatientMayCancel ?? false,
    window: Cancellation?.Window ? lengthFrom(Cancellation.Window, "") : null,
    isExempt: Cancellation?.ExemptIfBookedInsideWindow ?? false,
    movingIsLate: Cancellation?.MoveInsideWindowIsLate ?? false,
    feeCode: Cancellation?.FeeProcCode ?? "",
    feeMode: Cancellation?.FeeMode ?? "PerHourOfVisit",
    recordsOnTime: Cancellation?.RecordOnTimeCancellation ?? false,
    requestList: Requests?.TaskListNum ?? null,
    requestPriority: Requests?.TaskPriority ?? null,
    requestLength: lengthFrom(Requests?.Length, "1:00"),
    recallHold: String(Requests?.RecallHoldDays ?? 30),
    reasons: (Requests?.ReasonTypes ?? []).map((one, key) => ({
      key,
      reason: one.Reason ?? "",
      type: one.AppointmentTypeNum ?? 0,
      needsProcedures: one.NeedsProcedures ?? false,
    })),
    hasWaitlist: Waitlist?.Enabled ?? false,
    daysOut: String(Waitlist?.MinDaysOut ?? 7),
    tasks: StaffTasks ? all(taskKinds, (name) => StaffTasks[name] ?? false) : noTasks,
    taskList: StaffTasks?.TaskListNum ?? null,
    taskLists: all(listKinds, (name) => StaffTasks?.TaskLists?.[name] ?? null),
    releases: Releases?.Enabled ?? false,
    releaseDays: String(Releases?.DefaultLatestDays ?? 45),
    soonDays: String(Releases?.SoonDays ?? 14),
    reopens: Releases?.ReopenOnCancel ?? false,
    tellsStaffSchedule: Releases?.NotifyStaffSchedule ?? false,
    tellsSignature: Releases?.NotifyWaitingSignature ?? false,
    tasksExpired: Releases?.ExpiryStaffTask ?? false,
    exhaustedList: Releases?.ExhaustedTaskListNum ?? null,
    autoRules: (Releases?.AutoRules ?? []).map((one, key) => ({
      key,
      name: one.Name,
      isOn: one.IsEnabled ?? true,
      codes: one.ProcCodes.join(", "),
      mode: one.Mode,
      hasPreset: one.UseProviderPreset ?? true,
      times: showTimes(one.Windows),
      latestDays: String(one.LatestDays ?? ""),
      minutes: String(one.MaxMinutes ?? 90),
      urgency: one.Preferences?.Urgency ?? "Routine",
      parts: one.Preferences?.PartsOfDay ?? [],
      withRecall: one.Preferences?.WithNextRecall ?? false,
      needsAssistant: one.Preferences?.NeedsAssistant ?? false,
    })),
  };
}
export const newVisit = (key: number, who: readonly Audience[]): Visit => ({
  key,
  type: 0,
  label: "",
  description: "",
  who: who.length > 0 ? who : allAudiences,
  mode: "Book",
  operatories: null,
  providers: null,
  isFirst: false,
});
export const newAutoRule = (key: number): AutoRule => ({
  key,
  name: "",
  isOn: true,
  codes: "",
  mode: "SelfSchedule",
  hasPreset: true,
  times: "",
  latestDays: "",
  minutes: "90",
  urgency: "Routine",
  parts: [],
  withRecall: false,
  needsAssistant: false,
});

// ---- What is wrong ---------------------------------------------------------------------------------------------------------------------

interface Known {
  typeName: (type: number) => string;
  isCode: (code: string) => boolean;
}

/** The server takes none without operatories, visit types and days, whether it is enabled or not. */
function generalFault({ name, operatories, busy, blockouts }: Draft): string | null {
  if (!name.trim()) return "type a name for the rule set.";
  if (operatories.length === 0) return "check the operatories that may be booked online.";
  if (busy?.length === 0)
    return "check the operatories whose appointments also block a time, or choose the booked operatory only.";
  return blockouts?.length === 0 ? "check the blockout types that block a time, or choose every blockout." : null;
}
function visitsFault({ visits }: Draft, { typeName }: Known): string | null {
  if (visits.length === 0) return "add the visit types patients may book.";
  if (visits.length > 100) return "at most 100 visit types.";
  for (const [at, one] of visits.entries()) {
    if (!one.type) return `row ${at + 1}: choose the appointment type.`;
    const name = typeName(one.type);
    if (visits.findIndex(({ type }) => type === one.type) < at) return `${name} is offered twice.`;
    if (one.who.length === 0) return `${name}: check who may book it.`;
    if (one.operatories?.length === 0) return `${name}: check its operatories, or choose all of the rule set's.`;
    if (one.providers?.length === 0) return `${name}: check its providers, or choose any provider.`;
  }
  return null;
}
function dayFault(day: Day): string | null {
  const [open, close] = [timeOfDay(day.open), timeOfDay(day.close, true)];
  if (open === null) return "type the open time as HH:MM (08:00).";
  if (close === null) return "type the close time as HH:MM (17:00).";
  if (close <= open) return "the close time is not after the open time.";
  if (day.latest.trim()) {
    const latest = timeOfDay(day.latest);
    if (latest === null) return "type the latest start as HH:MM, or leave it blank.";
    if (latest < open || latest >= close) return "the latest start is not between the open and close times.";
  }
  const { value, fault } = readBreaks(day.breaks);
  if (fault !== null) return fault;
  const out = value.find((one) => (timeOfDay(one.Start) ?? 0) < open || (timeOfDay(one.End, true) ?? 0) > close);
  return out ? `the break ${out.Start}-${out.End} is not inside the open hours.` : null;
}
function hoursFault({ days }: Draft): string | null {
  if (!weekdays.some((day) => days[day].isOpen)) return "check the days online booking is open.";
  for (const day of weekdays) {
    const fault = days[day].isOpen ? dayFault(days[day]) : null;
    if (fault) return `${day}: ${fault}`;
  }
  return null;
}
function bookingFault(draft: Draft): string | null {
  const step = lengthOf(draft.step);
  if (!step || step > 24 * 60)
    return "type how often times are offered as h:mm, more than 0:00 and at most 24:00 (0:30).";
  if (lengthOf(draft.notice) === null) return "type the least notice as h:mm (1:00; 0:00 for none).";
  if (!wholeOf(draft.daysAhead, 1, 730)) return "type the last bookable day as days ahead, 1 to 730.";
  if (wholeOf(draft.mostHeld, 1, 999) === undefined)
    return "type the most future appointments a patient may hold, 1 to 999, or leave it blank for no limit.";
  const [from, to] = [lengthOf(draft.gapFrom), lengthOf(draft.gapTo)];
  if (from === null || to === null) return "type the gaps packing does not allow as h:mm (0:30 to 1:00).";
  return draft.isPacked && (from === 0 || to <= from)
    ? "the gaps packing does not allow start above 0:00 and end after they start (0:30 to 1:00)."
    : null;
}
function cancellationFault({ window, feeCode }: Draft, { isCode }: Known): string | null {
  if (window !== null && !lengthOf(window))
    return "type the late window as h:mm (24:00), or choose the practice's broken appointment interval.";
  const code = feeCode.trim();
  return code && !isCode(code) ? `${code} is not a procedure code.` : null;
}
function requestsFault({ requestLength, recallHold, reasons, daysOut }: Draft): string | null {
  if (!lengthOf(requestLength)) return "type the length used to check preferred times as h:mm (1:00).";
  if (typeof wholeOf(recallHold, 0, 365) !== "number") return "type the recall hold as days, 0 to 365.";
  if (reasons.length > 100) return "at most 100 reasons.";
  for (const [at, one] of reasons.entries()) {
    if (!one.reason.trim()) return `reason ${at + 1}: type the reason a patient gives.`;
    if (!one.type) return `reason ${at + 1}: choose the visit type it is booked as.`;
  }
  return typeof wholeOf(daysOut, 0, 3650) === "number" ? null : "type the days out for the waitlist, 0 to 3650.";
}
function autoFault(one: AutoRule, { isCode }: Known): string | null {
  if (!one.name.trim()) return "type a name for the rule.";
  const codes = readCodes(one.codes, isCode).fault;
  if (codes) return codes;
  const times = one.hasPreset ? null : readTimes(one.times).fault;
  if (times) return `the times: ${times}`;
  if (wholeOf(one.latestDays, 1, 365) === undefined)
    return "type the latest date as days, 1 to 365, or leave it blank.";
  return wholeOf(one.minutes, 10, 600) ? null : "type the longest visit in minutes, 10 to 600.";
}
function releasesFault({ releaseDays, soonDays, autoRules }: Draft, known: Known): string | null {
  if (!wholeOf(releaseDays, 1, 365)) return "type how many days a release stays open, 1 to 365.";
  if (!wholeOf(soonDays, 1, 90)) return "type what Soon means in days, 1 to 90.";
  if (autoRules.length > 50) return "at most 50 automatic rules.";
  for (const [at, one] of autoRules.entries()) {
    const fault = autoFault(one, known);
    if (fault) return `automatic rule ${at + 1}: ${fault}`;
  }
  return null;
}
/** The first thing that is wrong, and in which part it stands. */
export function ruleFault(draft: Draft, known: Known): { section: Section; text: string } | null {
  const faults: readonly (readonly [Section, string | null])[] = [
    ["General", generalFault(draft)],
    ["Visit types", visitsFault(draft, known)],
    ["Hours", hoursFault(draft)],
    ["Booking", bookingFault(draft)],
    ["Cancellation", cancellationFault(draft, known)],
    ["Requests and waitlist", requestsFault(draft)],
    ["Releases", releasesFault(draft, known)],
  ];
  const found = faults.find(([, fault]) => fault);
  return found ? { section: found[0], text: `${found[0]}: ${found[1]}` } : null;
}

// ---- What is saved ---------------------------------------------------------------------------------------------------------------------

const inOrder = (numbers: readonly number[]): number[] => [...new Set(numbers)].toSorted((one, other) => one - other);
const whoOf = (who: readonly Audience[]): Audience[] => allAudiences.filter((one) => who.includes(one));

/** Only after `ruleFault` found nothing. What no page shows comes from the rule set as it was. */
export function bodyOf(draft: Draft, old: Rule | null): Body {
  return {
    Name: draft.name.trim(),
    IsEnabled: draft.isOn,
    ClinicNum: draft.clinic,
    Audiences: whoOf(draft.who),
    OperatoryNums: inOrder(draft.operatories),
    BusyOperatoryNums: draft.busy && inOrder(draft.busy),
    BlockingBlockoutTypes: draft.blockouts && inOrder(draft.blockouts),
    VisitTypes: draft.visits.map((one) => ({
      AppointmentTypeNum: one.type,
      Label: one.label.trim() || null,
      Description: one.description.trim() || null,
      Audiences: whoOf(one.who),
      Mode: one.mode,
      OperatoryNums: one.operatories && inOrder(one.operatories),
      ProvNums: one.providers && inOrder(one.providers),
      IsDefault: one.isFirst,
    })),
    Days: weekdays.flatMap((Day) => {
      const day = draft.days[Day];
      if (!day.isOpen) return [];
      const latest = timeOfDay(day.latest);
      const breaks = readBreaks(day.breaks).value ?? [];
      return {
        Day,
        Open: timeTo(timeOfDay(day.open) ?? 0),
        Close: timeTo(timeOfDay(day.close, true) ?? 0),
        ...(latest !== null && { LatestStart: timeTo(latest) }),
        ...(breaks.length > 0 && { Breaks: [...breaks] }),
      };
    }),
    SlotStep: lengthTo(draft.step),
    LeadTime: lengthTo(draft.notice),
    MaxDaysAhead: Number(draft.daysAhead),
    MaxFutureAppointments: wholeOf(draft.mostHeld, 1, 999) ?? null,
    Packing: {
      Enabled: draft.isPacked,
      MaxDeadAir: lengthTo(draft.gapFrom),
      MinUsableGap: lengthTo(draft.gapTo),
      EmptyDayWallsOnly: draft.onlyAtWalls,
    },
    Confirmation: { ...draft.statuses },
    Cancellation: {
      PatientMayCancel: draft.mayCancel,
      Window: draft.window === null ? null : lengthTo(draft.window),
      ExemptIfBookedInsideWindow: draft.isExempt,
      MoveInsideWindowIsLate: draft.movingIsLate,
      FeeProcCode: draft.feeCode.trim() || null,
      FeeMode: draft.feeMode,
      RecordOnTimeCancellation: draft.recordsOnTime,
    },
    Requests: {
      ...(old?.Requests?.MaxPreferredTimes && { MaxPreferredTimes: old.Requests.MaxPreferredTimes }),
      TaskListNum: draft.requestList,
      TaskPriority: draft.requestPriority,
      Length: lengthTo(draft.requestLength),
      RecallHoldDays: Number(draft.recallHold),
      ReasonTypes: draft.reasons.map((one) => ({
        Reason: one.reason.trim(),
        AppointmentTypeNum: one.type,
        NeedsProcedures: one.needsProcedures,
      })),
    },
    Waitlist: { Enabled: draft.hasWaitlist, MinDaysOut: Number(draft.daysOut) },
    StaffTasks: { ...draft.tasks, TaskListNum: draft.taskList, TaskLists: { ...draft.taskLists } },
    Releases: {
      ...(old?.Releases?.Presets && { Presets: old.Releases.Presets }),
      Enabled: draft.releases,
      DefaultLatestDays: Number(draft.releaseDays),
      SoonDays: Number(draft.soonDays),
      ReopenOnCancel: draft.reopens,
      NotifyStaffSchedule: draft.tellsStaffSchedule,
      NotifyWaitingSignature: draft.tellsSignature,
      ExpiryStaffTask: draft.tasksExpired,
      ExhaustedTaskListNum: draft.exhaustedList,
      AutoRules: draft.autoRules.map((one) => ({
        Name: one.name.trim(),
        IsEnabled: one.isOn,
        ProcCodes: [...(readCodes(one.codes, () => true).value ?? [])],
        Mode: one.mode,
        UseProviderPreset: one.hasPreset,
        ...(!one.hasPreset && { Windows: [...(readTimes(one.times).value ?? [])] }),
        LatestDays: wholeOf(one.latestDays, 1, 365) ?? null,
        MaxMinutes: Number(one.minutes),
        Preferences: {
          Urgency: one.urgency,
          PartsOfDay: [...one.parts],
          WithNextRecall: one.withRecall,
          NeedsAssistant: one.needsAssistant,
        },
      })),
    },
  };
}
/** Of a stored one only the parts that differ: another's change of the rest isn't taken back. */
export function changesOf(draft: Draft, old: Rule): Partial<Body> {
  const [next, before] = [bodyOf(draft, old), bodyOf(draftOf(old), old)];
  return Object.fromEntries(
    Object.entries(next).filter(
      ([name, value]) => JSON.stringify(value) !== JSON.stringify(before[name as keyof Body]),
    ),
  ) as Partial<Body>;
}

// ---- In the list -----------------------------------------------------------------------------------------------------------------------

export const whoText = (who: readonly Audience[]): string =>
  who.length === audiences.length
    ? "Everyone"
    : audiences
        .filter(({ value }) => who.includes(value))
        .map(({ text }) => text)
        .join(", ") || "nobody";
export const openText = (days: Rule["Days"]): string =>
  showDays(
    days.map(({ Day }) => Day),
    3,
  ) || "none";
