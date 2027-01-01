// SPDX-License-Identifier: AGPL-3.0-or-later
// Billing Options: whose statements are made, and what stands on them. The practice's defaults come first, or those of the one chosen clinic.
import type { Schemas } from "../../../api/types";
import { addDays, addMonths, type Day } from "../../../ui/dates";
import { type Cents, readMoney, showMoney, toDollars } from "../../../ui/money";

export type Ages = "Any" | "Over30" | "Over60" | "Over90";
export const ages: readonly { value: Ages; text: string }[] = [
  { value: "Any", text: "Any Balance" },
  { value: "Over30", text: "Over 30 Days" },
  { value: "Over60", text: "Over 60 Days" },
  { value: "Over90", text: "Over 90 Days" },
];

export interface Options {
  /** Empty: all clinics. */
  clinics: readonly number[];
  /** Each clinic with its own defaults. Only for several. */
  isByClinic: boolean;
  /** Empty: all. */
  billingTypes: ReadonlySet<number>;
  age: Ages;
  /** Null: today. */
  notBilledSince: Day | null;
  lessThan: string;
  /** Left out by their insurance filing code. */
  filingCodes: "None" | "All" | ReadonlySet<number>;
  includeChanged: boolean;
  excludeBadAddresses: boolean;
  excludeInsPending: boolean;
  daysInsPending: string;
  excludeUnsentProcs: boolean;
  excludeInactive: boolean;
  showNegative: boolean;
  ignoreInPerson: boolean;
  /** Null: from the beginning. */
  from: Day | null;
  to: Day | null;
  intermingled: boolean;
  singlePatient: boolean;
  superFamily: boolean;
  sinceZero: boolean;
  serviceDateView: boolean;
  note: string;
}

/** The value of a preference: the clinic's own, where it has one. */
export type Pref = (name: string) => string;

/** With one clinic chosen its own defaults count, as far as it has them. */
export function prefOfClinic(
  practice: Pref,
  rows: readonly { ClinicNum: number | null; PrefName: string; ValueString: string }[],
  clinics: readonly number[],
): Pref {
  const [only, ...others] = clinics;
  if (!only || others.length > 0) return practice;
  const own = new Map(rows.filter(({ ClinicNum }) => ClinicNum === only).map((one) => [one.PrefName, one.ValueString]));
  return (name) => own.get(name) ?? practice(name);
}

const numbers = (text: string): number[] =>
  text
    .split(",")
    .map((one) => one.trim())
    .filter((one) => /^-?\d+$/.test(one))
    .map(Number);
const isOn = (value: string): boolean => value === "1";

/** What is chosen when the page opens or another clinic is chosen. `known`: the billing types and filing codes that there are. */
export function filterFrom(
  pref: Pref,
  known: { billingTypes: readonly number[]; filingCodes: readonly number[] },
): Pick<
  Options,
  | "billingTypes"
  | "age"
  | "lessThan"
  | "filingCodes"
  | "includeChanged"
  | "excludeBadAddresses"
  | "excludeInsPending"
  | "daysInsPending"
  | "excludeUnsentProcs"
  | "excludeInactive"
  | "showNegative"
  | "ignoreInPerson"
  | "sinceZero"
  | "note"
> {
  const codes = numbers(pref("BillingSelectInsFilingCodes"));
  const age = ({ "30": "Over30", "60": "Over60", "90": "Over90" } as const)[pref("BillingAgeOfAccount")] ?? "Any";
  const less = Number(pref("BillingExcludeLessThan") || 0);
  const excludeInsPending = isOn(pref("BillingExcludeInsPending"));
  return {
    billingTypes: new Set(numbers(pref("BillingSelectBillingTypes")).filter((num) => known.billingTypes.includes(num))),
    age,
    lessThan: showMoney(Number.isFinite(less) ? Math.round(less * 100) : 0),
    filingCodes:
      codes.length === 0
        ? "None"
        : codes.includes(-1)
          ? "All"
          : new Set(codes.filter((num) => known.filingCodes.includes(num))),
    includeChanged: isOn(pref("BillingIncludeChanged")),
    excludeBadAddresses: isOn(pref("BillingExcludeBadAddresses")),
    excludeInsPending,
    daysInsPending: excludeInsPending ? String(Number(pref("BillingDaysExcludeInsPending")) || 0) : "0",
    excludeUnsentProcs: isOn(pref("BillingExcludeIfUnsentProcs")),
    excludeInactive: isOn(pref("BillingExcludeInactive")),
    showNegative: !isOn(pref("BillingExcludeNegative")),
    ignoreInPerson: isOn(pref("BillingIgnoreInPerson")),
    sinceZero: isOn(pref("BillingShowTransSinceBalZero")),
    note: pref("BillingDefaultsNote"),
  };
}

export const firstOptions = (pref: Pref, known: Parameters<typeof filterFrom>[1], today: Day): Options => ({
  ...filterFrom(pref, known),
  clinics: [],
  isByClinic: false,
  notBilledSince: addMonths(today, -1),
  from: addDays(today, -(Number(pref("BillingDefaultsLastDays")) || 0)),
  to: today,
  intermingled: isOn(pref("BillingDefaultsIntermingle")),
  singlePatient: isOn(pref("BillingDefaultsSinglePatient")),
  superFamily: false,
  serviceDateView: isOn(pref("BillingDefaultServiceDateView")),
});

/** After Billing Defaults were saved: what they name is chosen anew, the rest stays. */
export function withDefaults(options: Options, pref: Pref, today: Day): Options {
  const first = firstOptions(pref, { billingTypes: [], filingCodes: [] }, today);
  const { from, to, intermingled, singlePatient, sinceZero, serviceDateView, note } = first;
  return { ...options, from, to, intermingled, singlePatient, sinceZero, serviceDateView, note };
}

/** Three choices of what belongs together on a statement exclude each other. */
export function together(
  options: Options,
  name: "intermingled" | "singlePatient" | "superFamily",
  isChosen: boolean,
): Options {
  const none = { intermingled: false, singlePatient: false, superFamily: false };
  if (isChosen) return { ...options, ...none, [name]: true };
  return { ...options, [name]: false };
}

/** The last so many days; null is all of the account. Chosen days and "since zero" exclude each other. */
export const lastDays = (options: Options, today: Day, days: number | null): Options => ({
  ...options,
  from: days === null ? null : addDays(today, -days),
  to: today,
  sinceZero: false,
});
export const daysChosen = ({ from, to, sinceZero }: Options, today: Day): number | null | undefined => {
  if (sinceZero || to !== today) return undefined;
  if (from === null) return null;
  return [30, 45, 90].find((days) => from === addDays(today, -days));
};

export const minusOne = "Must be 0 or more days.";
export interface Fault {
  field: "lessThan" | "daysInsPending";
  text: string;
}
export function faultOf({ lessThan, daysInsPending, excludeInsPending }: Options): Fault | null {
  const { fault } = readMoney(lessThan);
  if (fault) return { field: "lessThan", text: fault };
  if (excludeInsPending && !/^\d*$/.test(daysInsPending.trim())) return { field: "daysInsPending", text: minusOne };
  return null;
}

export function bodyOf(options: Options): Schemas["WorkflowStatementBillingOptions"] {
  const { filingCodes, clinics } = options;
  const isByClinic = options.isByClinic && clinics.length > 1;
  const chosen = typeof filingCodes === "string" ? [] : [...filingCodes];
  const less: Cents = readMoney(options.lessThan).value ?? 0;
  return {
    ClinicNums: [...clinics],
    UseClinicDefaults: isByClinic,
    LastStatementBefore: options.notBilledSince,
    AgeOfAccount: options.age,
    BillingTypes: [...options.billingTypes],
    InsFilingCodes: typeof filingCodes === "string" ? filingCodes : chosen.length > 0 ? "Chosen" : "None",
    InsFilingCodeNums: chosen,
    ExcludeBadAddresses: options.excludeBadAddresses,
    ExcludeNegative: !options.showNegative,
    ExcludeLessThan: toDollars(less),
    ExcludeInactive: options.excludeInactive,
    IgnoreInPerson: options.ignoreInPerson,
    IncludeChanged: options.includeChanged,
    ExcludeInsPending: options.excludeInsPending,
    DaysInsPendingExclude: options.excludeInsPending ? Number(options.daysInsPending.trim() || 0) : 0,
    ExcludeIfUnsentProcs: options.excludeUnsentProcs,
    SuperFamily: options.superFamily,
    SinglePatient: options.singlePatient,
    Intermingled: options.intermingled,
    DateRangeFrom: options.from,
    DateRangeTo: options.to,
    ShowTransSinceBalZero: options.sinceZero,
    IsServiceDateView: options.serviceDateView,
    // Each clinic has its own message then.
    Note: isByClinic ? null : options.note,
  };
}

// ---- Save As Default ---------------------------------------------------------------------------------------------------------------

interface Row {
  PrefName?: string;
  ValueString?: string;
}
export interface Change {
  PrefName: string;
  ValueString: string;
  /** Null: there was none. */
  ValueOld: string | null;
}
const bit = (is: boolean): string => (is ? "1" : "0");
const isSameSet = (one: string, other: string): boolean =>
  numbers(one).toSorted().join() === numbers(other).toSorted().join();

/** Each preference with the value that stands on the page now. The days and who stands together are not among them. */
function valuesOf(options: Options, isOfClinic: boolean): [name: string, value: string][] {
  const { billingTypes, filingCodes, age, excludeInsPending } = options;
  const less = readMoney(options.lessThan).value;
  const codes = filingCodes === "All" ? "-1" : filingCodes === "None" ? "" : [...filingCodes].join();
  return [
    ["BillingIncludeChanged", bit(options.includeChanged)],
    ["BillingSelectBillingTypes", [...billingTypes].join()],
    ["BillingAgeOfAccount", age === "Any" ? "" : age.slice("Over".length)],
    ["BillingDaysExcludeInsPending", excludeInsPending ? String(Number(options.daysInsPending.trim() || 0)) : "0"],
    ["BillingExcludeBadAddresses", bit(options.excludeBadAddresses)],
    ["BillingExcludeInactive", bit(options.excludeInactive)],
    ["BillingExcludeNegative", bit(!options.showNegative)],
    ["BillingExcludeInsPending", bit(excludeInsPending)],
    ["BillingExcludeIfUnsentProcs", bit(options.excludeUnsentProcs)],
    ["BillingExcludeLessThan", less == null ? "" : String(toDollars(less))],
    ["BillingIgnoreInPerson", bit(options.ignoreInPerson)],
    ["BillingDefaultsNote", options.note],
    ["BillingSelectInsFilingCodes", codes],
    // One of them is a clinic's own, the other is only for the whole practice.
    isOfClinic
      ? ["BillingShowTransSinceBalZero", bit(options.sinceZero)]
      : ["BillingDefaultServiceDateView", bit(options.serviceDateView)],
  ];
}

const isSame = (name: string, one: string, other: string): boolean => {
  if (name === "BillingExcludeLessThan") return Number(one || 0) === Number(other || 0);
  if (name.startsWith("BillingSelect")) return isSameSet(one, other);
  return one === other;
};

/** What Save As Default changes: the practice's defaults, or with `clinic` those that one clinic has of its own. */
export function defaultsToSave(options: Options, practice: readonly Row[], clinic?: readonly Row[]): Change[] {
  const find = (rows: readonly Row[], name: string) => rows.find((one) => one.PrefName === name)?.ValueString;
  return valuesOf(options, clinic !== undefined).flatMap(([PrefName, ValueString]) => {
    const old = find(clinic ?? practice, PrefName);
    if (old !== undefined && isSame(PrefName, old, ValueString)) return [];
    // A clinic without a message of its own goes on with the practice's.
    const isPracticeMessage = PrefName === "BillingDefaultsNote" && ValueString === (find(practice, PrefName) ?? "");
    if (clinic && old === undefined && isPracticeMessage) return [];
    return [{ PrefName, ValueString, ValueOld: old ?? null }];
  });
}
/** Whose defaults they are: one clinic's, the practice's (null), or nobody's with several clinics. */
export const defaultsOf = (clinics: readonly number[]): number | null | undefined =>
  clinics.length > 1 ? undefined : clinics[0] || null;

export type Dunning = Schemas["Dunning"];
export interface DunningLine {
  type: string;
  aging: string;
  insurance: string;
  message: string;
  bold: string;
  hasEmail: boolean;
}
export const dunningLine = (one: Dunning, typeOf: (num: number) => string): DunningLine => ({
  type: one.BillingType ? typeOf(one.BillingType) : "all",
  aging: one.AgeAccount ? `Over ${one.AgeAccount}` : "any",
  insurance: one.InsIsPending === "Yes" ? "Yes" : one.InsIsPending === "No" ? "No" : "any",
  message: one.DunMessage ?? "",
  bold: one.MessageBold ?? "",
  hasEmail: Boolean(one.EmailBody || one.EmailSubject),
});
/** Messages of the chosen clinics; they keep their order, as the lower one counts. */
export const dunningsOf = (all: readonly Dunning[], clinics: readonly number[]): Dunning[] =>
  all.filter(({ ClinicNum }) => clinics.length === 0 || clinics.includes(ClinicNum ?? 0));
