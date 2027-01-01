// SPDX-License-Identifier: AGPL-3.0-or-later
// A recall type while it is edited (FormRecallTypeEdit.cs): which of the three special ones it is stands in the preferences, its triggers and
// its blockouts in lists of their own.
import type { Schemas } from "../../api/types";
import type { ListRows } from "../../app/lists";

export type RecallType = ListRows["RecallTypes"];
type Interval = Schemas["Interval"];
export type Special = "None" | "Prophy" | "ChildProphy" | "Perio";

const preferences = {
  Prophy: "RecallTypeSpecialProphy",
  ChildProphy: "RecallTypeSpecialChildProphy",
  Perio: "RecallTypeSpecialPerio",
} as const;
const specials = Object.keys(preferences) as (keyof typeof preferences)[];
export const specialNames: Record<Special, string> = {
  None: "None",
  Prophy: "Prophy",
  ChildProphy: "ChildProphy",
  Perio: "Perio",
};

type PrefOf = (name: string) => string;
export const specialOf = (prefOf: PrefOf, number: number): Special =>
  specials.find((one) => number > 0 && Number(prefOf(preferences[one])) === number) ?? "None";
/** The type that has this part now, 0 for none. */
export const holderOf = (prefOf: PrefOf, special: Special): number =>
  special === "None" ? 0 : Number(prefOf(preferences[special])) || 0;

export interface PrefChange {
  PrefName: string;
  ValueString: string;
  ValueOld: string;
}

/** A type has one part at most, and each part one type: taking it from another one is a change of the same preference. */
export function prefChanges(
  prefOf: PrefOf,
  number: number,
  { special, adultAge }: Pick<Draft, "special" | "adultAge">,
): readonly PrefChange[] {
  const change = (PrefName: string, ValueString: string): PrefChange[] => {
    const ValueOld = prefOf(PrefName);
    return ValueOld === ValueString || (!Number(ValueOld) && ValueString === "0")
      ? []
      : [{ PrefName, ValueString, ValueOld }];
  };
  return [
    ...specials.flatMap((one) => {
      if (one === special) return change(preferences[one], String(number));
      return holderOf(prefOf, one) === number ? change(preferences[one], "0") : [];
    }),
    ...(special === "ChildProphy" ? change("RecallAgeAdult", adultAge.trim()) : []),
  ];
}

export interface Draft {
  Description: string;
  special: Special;
  years: string;
  months: string;
  weeks: string;
  days: string;
  TimePattern: string;
  AppendToSpecial: boolean;
  /** By their codes. */
  procedures: readonly string[];
  triggers: readonly string[];
  blockouts: readonly number[];
  /** Only of ChildProphy: below this age a patient is a child. */
  adultAge: string;
}

const text = (number: number | undefined) => String(number ?? 0);
export const intervalFields = ({ Years, Months, Weeks, Days }: Interval) => ({
  years: text(Years),
  months: text(Months),
  weeks: text(Weeks),
  days: text(Days),
});

const isNumber = (typed: string, most: number) => /^\d{1,4}$/.test(typed.trim() || "0") && Number(typed) <= most;
export const intervalOf = ({ years, months, weeks, days }: Draft): Interval => ({
  Years: Number(years),
  Months: Number(months),
  Weeks: Number(weeks),
  Days: Number(days),
});

/** "6m1d", as the program writes it. */
export const intervalText = ({ Years = 0, Months = 0, Weeks = 0, Days = 0 }: Interval): string =>
  [
    [Years, "y"],
    [Months, "m"],
    [Weeks, "w"],
    [Days, "d"],
  ]
    .filter(([count]) => count)
    .map(([count, unit]) => `${count}${unit}`)
    .join("");

export const isSameInterval = (one: Interval, other: Interval): boolean => intervalText(one) === intervalText(other);

export function faultOf(draft: Draft): string | null {
  if (!draft.Description.trim()) return "Description cannot be blank.";
  const isGood =
    isNumber(draft.years, 127) &&
    isNumber(draft.months, 255) &&
    isNumber(draft.weeks, 255) &&
    isNumber(draft.days, 255);
  if (draft.special !== "ChildProphy" && !isGood) return "Please fix data entry errors first.";
  if (draft.special === "ChildProphy" && !isNumber(draft.adultAge, 255)) return "Please fix data entry errors first.";
  return draft.procedures.join(",").length > 255 ? "There are too many procedures." : null;
}

/** The type itself. ChildProphy has no interval of its own: the one of Prophy counts. */
export const bodyOf = (draft: Draft) => ({
  Description: draft.Description,
  TimePattern: draft.TimePattern,
  AppendToSpecial: draft.AppendToSpecial,
  Procedures: draft.procedures.join(","),
  ...(draft.special !== "ChildProphy" && { DefaultInterval: intervalOf(draft) }),
});

/** Why it can't become another special type: recalls of patients hang on what it is. */
export function specialFault(
  special: Special,
  own: { special: Special; count: number },
  others: number,
): string | null {
  if (special === own.special) return null;
  if (own.count > 0) return `Cannot change Special Type. Patients using this recall type: ${own.count}`;
  return others > 0
    ? `Cannot change Special Type to one that is set for another recall type and in use by patients. Patients using the other recall type: ${others}`
    : null;
}

type Progress = Schemas["RecallSynchProgress"];
export const isRunning = (progress: Progress | undefined): boolean =>
  progress?.State === "Queued" || progress?.State === "Running";

export function progressText(progress: Progress | undefined): string {
  const idle = "Forces a resynchronization of recall for all patients.";
  if (!progress || progress.State === "None") return idle;
  const { State, PatientsDone, PatientsTotal, RecallsAdded, RecallsChanged, PatientsFailed } = progress;
  if (State === "Queued") return "Recall Sync begins in a moment.";
  const number = (count: number) => count.toLocaleString("en-US");
  const counts = `${number(RecallsAdded)} recalls added, ${number(RecallsChanged)} changed`;
  if (State === "Running") return `${number(PatientsDone)} of ${number(PatientsTotal)} patients. ${counts}.`;
  const failed = PatientsFailed > 0 ? ` ${number(PatientsFailed)} patients could not be done.` : "";
  const end = State === "Cancelled" ? "stopped" : State === "Failed" ? "failed" : "is done";
  return `The last Recall Sync ${end}: ${counts}.${failed}`;
}
