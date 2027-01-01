// SPDX-License-Identifier: AGPL-3.0-or-later
// What may be done with an appointment, and why not, before anybody tries. The API looks at all of it again. ControlAppt.cs,
// AppointmentL.cs and ApptPermissionRules.cs of the Windows app.
import type { Operations, Schemas } from "../../../api/types";
import { isPrefOn, type Lists, prefOf } from "../../../app/lists";
import { nameOf } from "../../../app/patient";
import type { Rights } from "../../../app/rights";
import { type Blocked, blockedText } from "../../../ui/Button";
import { type Day, shortDate, timeText, weekDay } from "../../../ui/dates";
import { type Cents, toDollars } from "../../../ui/money";
import { minutesOf } from "../book/answers";

/** What the acts need to know of an appointment, from the book or from its own window. */
export interface Subject {
  AptNum: number;
  ETag: string;
  AptStatus: Schemas["ApptStatus"];
  AptDateTime: string | null;
  Op: number | null;
  PatNum: number;
  ProvNum: number | null;
  ClinicNum: number | null;
  Priority: Schemas["ApptPriority"];
  Note: string;
  ProcDescript: string;
  /** Only with the setting that keeps recalls off the Unscheduled List. */
  isRecall: boolean;
  CodeNums: readonly number[];
  name: string;
  /** Nobody may schedule this patient. */
  isRestricted: boolean;
}

type Row = Partial<Schemas["Appointment"]> & { ETag: string; IsRecallAppointment?: boolean | null };
type Who = Parameters<typeof nameOf>[0] & { IsSchedulingRestricted?: boolean };

export const subjectOf = (row: Row, patient: Who | undefined, CodeNums: readonly number[]): Subject => ({
  AptNum: row.AptNum ?? 0,
  ETag: row.ETag,
  AptStatus: row.AptStatus ?? "None",
  AptDateTime: row.AptDateTime ?? null,
  Op: row.Op ?? null,
  PatNum: row.PatNum ?? 0,
  ProvNum: row.ProvNum ?? null,
  ClinicNum: row.ClinicNum ?? null,
  Priority: row.Priority ?? "Normal",
  Note: row.Note ?? "",
  ProcDescript: row.ProcDescript ?? "",
  isRecall: row.IsRecallAppointment === true,
  CodeNums,
  name: patient ? nameOf(patient) : "",
  isRestricted: patient?.IsSchedulingRestricted === true,
});

export type Act = "pin" | "unschedule" | "break" | "asap" | "complete" | "delete";
type Settings = Lists<"Prefs" | "ProcedureCodes">;

const isNote = ({ AptStatus }: Pick<Subject, "AptStatus">) => AptStatus === "PtNote" || AptStatus === "PtNoteCompleted";
const restricted: Blocked = { why: "Not allowed due to patient restriction: Appointment Scheduling." };
const isFree = ({ needs, why }: Blocked) => !needs && !why;
const first = (...all: readonly Blocked[]): Blocked => all.find((one) => !isFree(one)) ?? {};

export const dayOf = ({ AptDateTime }: Pick<Subject, "AptDateTime">): Day => AptDateTime?.slice(0, 10) ?? "";

/** Nothing when it may be done. */
export function whyNot(
  act: Act,
  one: Subject,
  { missing }: Pick<Rights, "missing">,
  { Prefs, ProcedureCodes }: Settings,
  today: Day,
): Blocked {
  const isComplete = one.AptStatus === "Complete";
  const edit = missing(isComplete ? "AppointmentCompleteEdit" : "AppointmentEdit");
  switch (act) {
    case "pin":
      return first(
        one.AptStatus === "Planned" ? {} : missing("AppointmentMove"),
        isComplete ? { why: "Not allowed to move completed appointments." } : {},
        one.isRestricted ? restricted : {},
      );
    case "unschedule":
      return first(
        isNote(one) ? { why: "Patient Notes cannot be sent to the Unscheduled List." } : {},
        isComplete ? missing("AppointmentCompleteEdit") : {},
        missing("AppointmentMove"),
        one.isRestricted ? restricted : {},
      );
    case "break":
      return first(edit, isNote(one) ? { why: "Patient Notes cannot be broken." } : {});
    case "asap":
      return missing("AppointmentEdit");
    case "delete":
      return missing(isComplete ? "AppointmentCompleteDelete" : "AppointmentDelete");
    case "complete": {
      const isLater = dayOf(one) > today;
      const hasNone = one.CodeNums.length === 0;
      // The practice can let a code pass the date up to which everything is locked. Then the API knows for each.
      const isByCode = ProcedureCodes.some((code) => code.BypassGlobalLock && code.BypassGlobalLock !== "NeverBypass");
      return first(
        missing("AppointmentEdit"),
        one.AptStatus === "PtNoteCompleted" ? { why: "It is completed." } : {},
        isLater && !isPrefOn(Prefs, "ApptAllowFutureComplete")
          ? { why: "Not allowed to set future appointments complete." }
          : {},
        hasNone && !isNote(one) && !isPrefOn(Prefs, "ApptAllowEmptyComplete")
          ? { why: "Appointments without procedures attached cannot be set complete." }
          : {},
        missing("ProcComplCreate", isByCode ? {} : { day: dayOf(one) }),
        !hasNone && isLater && !isPrefOn(Prefs, "FutureTransDatesAllowed")
          ? { why: "Not allowed to set procedures complete with future dates." }
          : {},
      );
    }
  }
}

export type Kind = NonNullable<Schemas["AppointmentBroken"]["BreakType"]>;
export const kindText: Readonly<Record<Kind, string>> = { Missed: "Missed", Cancelled: "Canceled" };

/** The setting `BrokenApptProcedure`: none, missed, canceled, both. */
const charted: readonly (readonly Kind[])[] = [[], ["Missed"], ["Cancelled"], ["Missed", "Cancelled"]];
export const kindsCharted = (prefs: Settings["Prefs"]): readonly Kind[] =>
  charted[Number(prefOf(prefs, "BrokenApptProcedure")) || 0] ?? [];

/** It has to be broken before it leaves its place, and how is always asked. */
export const mustBreak = (one: Pick<Subject, "AptStatus">, prefs: Settings["Prefs"]): boolean =>
  one.AptStatus === "Scheduled" && isPrefOn(prefs, "BrokenApptRequiredOnMove");
export function kindsRequired(prefs: Settings["Prefs"]): readonly Kind[] {
  const kinds = kindsCharted(prefs);
  return kinds.length > 0 ? kinds : ["Missed", "Cancelled"];
}

/** The two codes that stand for a broken appointment. A practice that doesn't have them charts nothing. */
export const codeFor = (kind: Kind, { ProcedureCodes }: Settings) =>
  ProcedureCodes.find((one) => one.ProcCode === (kind === "Missed" ? "D9986" : "D9987"));

/** What is entered about a broken appointment. What nobody has touched is the API's to work out. */
export interface Breaking {
  kind: Kind | null;
  isCharged: boolean;
  fee?: Cents | null;
  date?: Day | null;
  ProvNum?: number;
  note: string;
  accountNote: string;
  /** Of a field that can't be read. */
  fault: string | null;
}
export const breakingOf = (kinds: readonly Kind[], kind?: Kind): Breaking => ({
  // One of two is never chosen for anybody: it decides what the patient pays.
  kind: kind ?? (kinds.length === 1 ? (kinds[0] ?? null) : null),
  isCharged: true,
  note: "",
  accountNote: "",
  fault: null,
});

/** What is still to do before it can be saved. */
export function toDo(breaking: Breaking, settings: Settings, today: Day): string | null {
  const { kind, isCharged, fee, date, fault } = breaking;
  if (!kind) return "Choose missed or canceled.";
  if (!isCharged || !codeFor(kind, settings)) return null;
  if (fault) return fault;
  if (fee === null) return "Enter an amount.";
  if (date === null) return "Enter a date.";
  if (date && date > today && !isPrefOn(settings.Prefs, "FutureTransDatesAllowed"))
    return "Completed procedures cannot be set for future dates.";
  return null;
}

export function brokenOf(breaking: Breaking, settings: Settings): Schemas["AppointmentBroken"] {
  const { kind, isCharged, fee, date, ProvNum, note, accountNote } = breaking;
  if (!kind || !codeFor(kind, settings)) return { BreakType: kind };
  if (!isCharged) return { BreakType: kind, IsProcedureCharted: false };
  return {
    BreakType: kind,
    ...(fee !== undefined && fee !== null && { ProcFee: toDollars(fee) }),
    ...(date && { ProcDate: date }),
    ...(ProvNum && { ProvNum }),
    ...(note.trim() && { Note: note }),
    ...(accountNote.trim() && { BillingNote: accountNote }),
  };
}

/** Where a broken appointment goes. Of a recall that the practice keeps off the Unscheduled List: it is deleted instead. */
export type Next = NonNullable<Operations["breakAppointment"]["Body"]["Then"]> | "Delete";
export function nextsOf(
  one: Subject,
  blocked: (act: Act, one: Subject) => Blocked,
): { value: Next; text: string; why?: string }[] {
  // As it will be when it goes there.
  const broken: Subject = { ...one, AptStatus: "Broken" };
  const entry = (value: Next, text: string, act: Act, as = broken) => {
    const why = blockedText(blocked(act, as));
    return { value, text, ...(why && { why }) };
  };
  return [
    one.isRecall
      ? entry("Delete", "Delete Appointment", "delete", one)
      : entry("Unscheduled", "Unscheduled List", "unschedule"),
    entry("Pinboard", "Pinboard", "pin"),
    { value: "Stay", text: "Leave on Appt Book" },
  ];
}

/** "Tue 01/12/2027 9:00 AM" */
export const whenText = ({ AptDateTime }: Pick<Subject, "AptDateTime">): string =>
  AptDateTime
    ? `${weekDay(AptDateTime.slice(0, 10)).slice(0, 3)} ${shortDate(AptDateTime.slice(0, 10))} ${timeText(minutesOf(AptDateTime))}`
    : "no time yet";

export const commlogOf = (one: Subject): Schemas["CommlogItem"] => ({
  PatNum: one.PatNum,
  TypeAuto: "APPT",
  Mode_: "None",
  SentOrReceived: "Neither",
  Note: ["Appt BROKEN for", one.ProcDescript.trim(), whenText(one)].filter(Boolean).join(" "),
});

/** The first thirty letters, so that one knows which note it is. */
export const startOf = (note: string): string => (note.length > 30 ? `${note.slice(0, 30)}...` : note);
