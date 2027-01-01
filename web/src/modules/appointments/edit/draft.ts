// SPDX-License-Identifier: AGPL-3.0-or-later
// What Edit Appointment has in its fields, where a new appointment begins, and what a type or a ticked procedure brings with it
// (FormApptEdit.cs, Appointments.cs of the Windows app).
import type { Schemas } from "../../../api/types";
import { defsOf, isPrefOn, type ListRows, type Lists, prefOf } from "../../../app/lists";
import type { Day } from "../../../ui/dates";
import { type Block, bookLists, minutesOf, type Operatory } from "../book/answers";
import { assignedTo, patternFor } from "../move/rules";

export type Window = Schemas["AppointmentEditWindow"];
export type Procedure = Window["Procedures"][number];
type Update = Schemas["AppointmentUpdate"];
type Stored = Partial<Schemas["Appointment"]>;
export type Type = ListRows["AppointmentTypes"];

export const editLists = [
  ...bookLists,
  "AppointmentTypes",
  "ProcedureCodes",
  "ProcCodeNotes",
  "Clinics",
  "ProviderClinicLinks",
  "Userods",
  "UserClinics",
  "DisplayFields",
] as const;
export type EditLists = Lists<(typeof editLists)[number]>;

/** Every field as a value of its own, so that one sees what was changed. Times are minutes of the day. */
export interface Draft {
  AptStatus: Schemas["ApptStatus"];
  Confirmed: number | null;
  UnschedStatus: number | null;
  isAsap: boolean;
  ProvNum: number | null;
  ProvHyg: number | null;
  IsHygiene: boolean;
  Assistant: number | null;
  ClinicNum: number | null;
  AppointmentTypeNum: number | null;
  ColorOverride: number;
  IsMirrored: boolean;
  IsNewPatient: boolean;
  TimeLocked: boolean;
  Pattern: string;
  PatternSecondary: string;
  ProvBarText: string;
  askedToArrive: number | null;
  arrived: number | null;
  seated: number | null;
  dismissed: number | null;
  Note: string;
  /** The plans that one of the past had then. The others have those that the patient has today. */
  plan1: number | null;
  plan2: number | null;
  /** The procedures on it, by number in a row. */
  procedures: string;
}
export const times = [
  ["askedToArrive", "DateTimeAskedToArrive", "Asked to arrive"],
  ["arrived", "DateTimeArrived", "Arrived"],
  ["seated", "DateTimeSeated", "Seated"],
  ["dismissed", "DateTimeDismissed", "Dismissed"],
] as const;

export const joined = (numbers: Iterable<number>): string =>
  [...new Set(numbers)].toSorted((one, other) => one - other).join();
export const numbersIn = (text: string): ReadonlySet<number> => new Set(text.split(",").filter(Boolean).map(Number));

/** The plans stand beside the appointment in the save; 0 is none. */
export const plansOf = ({ plan1, plan2 }: Partial<Draft>): { InsPlan1?: number; InsPlan2?: number } => ({
  ...(plan1 !== undefined && { InsPlan1: plan1 ?? 0 }),
  ...(plan2 !== undefined && { InsPlan2: plan2 ?? 0 }),
});

/** Two people have changed which procedures are on it: each one's ticks count, and nobody's are taken back. */
export function withOwn(before: string, mine: string, theirs: string): string {
  const [had, have, now] = [numbersIn(before), numbersIn(mine), numbersIn(theirs)];
  return joined([
    ...[...now].filter((one) => have.has(one) || !had.has(one)),
    ...[...have].filter((one) => !had.has(one)),
  ]);
}

/** Midnight, or nothing: nobody has come yet. */
const timeIn = (time: string | null | undefined): number | null => minutesOf(time) || null;
export const isNote = (status: Schemas["ApptStatus"] | undefined): boolean =>
  status === "PtNote" || status === "PtNoteCompleted";
const isOn = (one: Procedure, AptNum: number, isPlanned: boolean): boolean =>
  (isPlanned ? one.PlannedAptNum : one.AptNum) === AptNum;

export function draftOf(one: Stored, procedures: readonly Procedure[]): Draft {
  const own = procedures.filter((each) => isOn(each, one.AptNum ?? 0, one.AptStatus === "Planned"));
  return {
    AptStatus: one.AptStatus ?? "Scheduled",
    Confirmed: one.Confirmed || null,
    UnschedStatus: one.UnschedStatus || null,
    isAsap: one.Priority === "ASAP",
    ProvNum: one.ProvNum || null,
    ProvHyg: one.ProvHyg || null,
    IsHygiene: one.IsHygiene ?? false,
    Assistant: one.Assistant || null,
    ClinicNum: one.ClinicNum || null,
    AppointmentTypeNum: one.AppointmentTypeNum || null,
    ColorOverride: one.ColorOverride ?? 0,
    IsMirrored: one.IsMirrored ?? false,
    IsNewPatient: one.IsNewPatient ?? false,
    TimeLocked: one.TimeLocked ?? false,
    Pattern: one.Pattern ?? "",
    PatternSecondary: one.PatternSecondary ?? "",
    ProvBarText: one.ProvBarText ?? "",
    askedToArrive: timeIn(one.DateTimeAskedToArrive),
    arrived: timeIn(one.DateTimeArrived),
    seated: timeIn(one.DateTimeSeated),
    dismissed: timeIn(one.DateTimeDismissed),
    Note: one.Note ?? "",
    plan1: one.InsPlan1 || null,
    plan2: one.InsPlan2 || null,
    procedures: joined(own.map((each) => each.ProcNum ?? 0)),
  };
}

/** What of it goes to the API. `at`: a time of the appointment's day. */
export function bodyOf(changes: Partial<Draft>, at: (minutes: number) => string): Update {
  const { isAsap, askedToArrive, arrived, seated, dismissed, procedures: _, plan1: __, plan2: ___, ...plain } = changes;
  const body: Update = {
    // Nobody is 0 there, as null would leave them.
    ...Object.fromEntries(Object.entries(plain).map(([name, value]) => [name, value ?? 0])),
    ...(isAsap !== undefined && { Priority: isAsap ? "ASAP" : "Normal" }),
  };
  for (const [name, field] of times)
    if (name in changes) body[field] = changes[name] == null ? null : at(changes[name]);
  return body;
}

// ---- A new one --------------------------------------------------------------------------------------------------------------------------

export interface Spot {
  day: Day;
  minutes: number;
  operatory: number;
}

/** Appointments.ComposeNewAppointment and AssignFieldsForOperatory: at a time of the book, or without one for the pinboard. */
export function composed(
  patient: Pick<Window["Patient"], "PriProv" | "SecProv" | "ClinicNum" | "AskToArriveEarly" | "IsNewPatient">,
  spot: Spot | null,
  blocks: readonly Block[],
  lists: EditLists,
): Draft {
  const pref = (name: string) => Number(prefOf(lists.Prefs, name)) || 0;
  const operatory: Operatory | undefined = lists.Operatories.find((one) => one.OperatoryNum === spot?.operatory);
  const here = blocks.filter((one) => one.SchedDate === spot?.day);
  const who = (isSecondary: boolean) =>
    operatory && spot ? assignedTo(operatory, here, lists.Providers, spot.minutes, isSecondary) : null;
  const [dentist, hygienist] = [who(false), who(true)];
  const takesAway = operatory !== undefined && isPrefOn(lists.Prefs, "ApptSecondaryProviderConsiderOpOnly");
  const early = patient.AskToArriveEarly;
  const draft = draftOf({ AptStatus: spot ? "Scheduled" : "UnschedList" }, []);
  return {
    ...draft,
    Confirmed: defsOf(lists.Defs, "ApptConfirmed")[0]?.DefNum ?? null,
    ProvNum: dentist ?? (patient.PriProv || pref("PracticeDefaultProv") || null),
    ProvHyg: hygienist ?? (takesAway ? null : patient.SecProv || null),
    IsHygiene: operatory ? operatory.IsHygiene || (dentist === null && hygienist !== null) : false,
    ClinicNum: operatory?.ClinicNum || patient.ClinicNum || null,
    IsMirrored: isPrefOn(lists.Prefs, "ApptMirrorSecondary"),
    IsNewPatient: patient.IsNewPatient ?? false,
    TimeLocked: isPrefOn(lists.Prefs, "AppointmentTimeIsLocked"),
    Pattern: patternFor([], { ProvNum: null, ProvHyg: null }, lists, lists.Prefs, 5),
    askedToArrive: spot && early > 0 && spot.minutes > early ? spot.minutes - early : null,
  };
}

// ---- Procedures ------------------------------------------------------------------------------------------------------------------------

/** One that hangs on another, as the work of a laboratory in Canada, goes with it. */
export function ticked(before: string, procedures: readonly Procedure[], ProcNum: number, is: boolean): string {
  const one = procedures.find((each) => each.ProcNum === ProcNum);
  const head = one?.ProcNumLab || ProcNum;
  const group = procedures.filter((each) => each.ProcNum === head || each.ProcNumLab === head);
  const numbers = new Set(numbersIn(before));
  for (const { ProcNum: number = 0 } of group) {
    if (is) numbers.add(number);
    else numbers.delete(number);
  }
  return joined(numbers);
}

const feeOf = ({ ProcFee = 0, UnitQty = 1, BaseUnits = 0 }: Procedure): number =>
  Math.round(ProcFee * 100) * Math.max(1, (UnitQty || 0) + (BaseUnits || 0));
export const rowFee = (one: Procedure): number => feeOf(one) / 100;
export function sumsOf(procedures: readonly Procedure[], on: ReadonlySet<number>): { fee: number; portion: number } {
  const own = procedures.filter((one) => on.has(one.ProcNum ?? 0));
  const portion = own.reduce((sum, one) => sum + Math.round((one.PatientPortion ?? 0) * 100), 0);
  return { fee: own.reduce((sum, one) => sum + feeOf(one), 0) / 100, portion: Math.max(0, portion) / 100 };
}

/** As long as its time isn't locked, the length follows from what is done and by whom. `null`: it stays. */
export function patternAfter(
  draft: Draft,
  procedures: readonly Procedure[],
  lists: EditLists,
  step: number,
  { mayResize, isForced = false }: { mayResize: boolean; isForced?: boolean },
): string | null {
  if (!mayResize || (draft.TimeLocked && !isForced)) return null;
  const on = numbersIn(draft.procedures);
  const codes = procedures.filter((one) => on.has(one.ProcNum ?? 0)).map((one) => one.CodeNum ?? 0);
  const { ProvNum } = draft;
  return patternFor(codes, { ProvNum, ProvHyg: draft.ProvHyg ?? ProvNum }, lists, lists.Prefs, step);
}

/** The codes that a type or a quick button names: "D0120,D1110", a code twice where it is wanted twice. */
export const codesIn = (
  text: string,
  codes: EditLists["ProcedureCodes"],
): readonly EditLists["ProcedureCodes"][number][] =>
  text.split(",").flatMap((word) => codes.find((one) => one.ProcCode === word.trim().split("#")[0]) ?? []);

/** Codes that somebody types with commas, in capitals or not: all of them, or none when one of them isn't there. */
export function severalIn(
  typed: string,
  codes: EditLists["ProcedureCodes"],
): readonly EditLists["ProcedureCodes"][number][] {
  const words = typed.split(",").flatMap((word) => word.trim().toUpperCase() || []);
  const found = words.map((word) => codes.find((one) => one.ProcCode.toUpperCase() === word));
  return found.every((one) => one !== undefined) ? found : [];
}

/** Whether a procedure is on nothing else, so that a type may take it. */
const isFree = (one: Procedure, AptNum: number, isPlanned: boolean): boolean => {
  const mine = (number: number | null | undefined) => !number || number === AptNum;
  return isPlanned ? !one.AptNum && mine(one.PlannedAptNum) : mine(one.AptNum) && mine(one.PlannedAptNum);
};
/** FormApptEdit.AptTypeHelper: which of the patient's procedures the type takes, and which codes the patient lacks. */
export function ofType(
  type: Type,
  draft: Draft,
  procedures: readonly Procedure[],
  AptNum: number,
  codes: EditLists["ProcedureCodes"],
): { on: string; missing: readonly number[]; isDetaching: boolean } | null {
  const wanted = codesIn(type.CodeStr, codes);
  if (wanted.length === 0) return null;
  const before = numbersIn(draft.procedures);
  const isPlanned = draft.AptStatus === "Planned";
  const numbers = new Set(wanted.map((one) => one.CodeNum));
  const on = new Set<number>();
  const missing: number[] = [];
  for (const { CodeNum } of wanted) {
    const own = procedures.filter((one) => one.CodeNum === CodeNum && !on.has(one.ProcNum ?? 0));
    const next = own.find((one) => before.has(one.ProcNum ?? 0)) ?? own.find((one) => isFree(one, AptNum, isPlanned));
    if (next?.ProcNum) on.add(next.ProcNum);
    else missing.push(CodeNum);
  }
  // What was ticked with one of its codes stays, however many they are.
  for (const one of procedures)
    if (before.has(one.ProcNum ?? 0) && numbers.has(one.CodeNum ?? 0)) on.add(one.ProcNum ?? 0);
  const isDetaching = procedures.some((one) => before.has(one.ProcNum ?? 0) && !numbers.has(one.CodeNum ?? 0));
  return { on: joined(on), missing, isDetaching };
}

// ---- Before it is saved ----------------------------------------------------------------------------------------------------------------

const wholeDay = 24 * 60;
export function faultsOf(mine: Draft, before: Draft, start: number | null, prefs: EditLists["Prefs"]) {
  const count = numbersIn(mine.procedures).size;
  const isMissing =
    count === 0 &&
    !isNote(mine.AptStatus) &&
    isPrefOn(prefs, "ApptsRequireProc") &&
    (mine.AptStatus === "Scheduled" || mine.AptStatus === "Planned" || numbersIn(before.procedures).size > 0);
  return {
    ProvNum: mine.ProvNum === null ? "Please select a provider." : null,
    Pattern:
      start !== null && start + mine.Pattern.length * 5 > wholeDay
        ? "You cannot have an appointment that starts and ends on different days."
        : mine.Pattern.length === 0
          ? "It has no length."
          : null,
    procedures: isMissing ? "At least one procedure must be attached to the appointment." : null,
  };
}

/** A status that stands for arriving, seating or leaving fills in its time, if there is none yet. */
export function timeFor(Confirmed: number | null, mine: Draft, prefs: EditLists["Prefs"], now: number): Partial<Draft> {
  const triggers = [
    ["arrived", "AppointmentTimeArrivedTrigger"],
    ["seated", "AppointmentTimeSeatedTrigger"],
    ["dismissed", "AppointmentTimeDismissedTrigger"],
  ] as const;
  const found = triggers.find(([, pref]) => Confirmed !== null && Number(prefOf(prefs, pref)) === Confirmed);
  return found && mine[found[0]] === null ? { [found[0]]: now } : {};
}

// ---- The time bar ----------------------------------------------------------------------------------------------------------------------

/** One cell for each step of the practice: whether the provider is needed. */
export const cellsOf = (pattern: string, step: number): readonly boolean[] =>
  Array.from({ length: Math.ceil(pattern.length / (step / 5)) }, (_, at) => pattern[at * (step / 5)] === "X");
export const patternOf = (cells: readonly boolean[], step: number): string =>
  cells.map((is) => (is ? "X" : "/").repeat(step / 5)).join("");
