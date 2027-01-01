// SPDX-License-Identifier: AGPL-3.0-or-later
// What somebody chooses for a report: what of it stands in the address, and what is asked of the API. A choice that isn't made is left out;
// the report's own default then counts, and the answer says which it was (`Used`).
import type { Schemas } from "../../api/types";
import type { InAddress } from "../../app/address";
import { addDays, type Day } from "../../ui/dates";
import type { Opening } from "./opens";
import { type Range, rangeIn } from "./period";
import type { RunRequest } from "./run";

export type Definition = Pick<Schemas["ReportDefinition"], "Report" | "Fields" | "Options">;
export type Option = Schemas["ReportOption"];

/** So many days old at least and at most, as on the page of the outstanding claims. Empty is no limit. */
export interface DaysOld {
  min?: number | undefined;
  max?: number | undefined;
}

export interface Choices {
  range?: Range | undefined;
  /** In place of a range. It stays so many days when the day changes. */
  old?: DaysOld | undefined;
  asOf?: Day | undefined;
  /** All when left out. */
  clinics?: readonly number[] | undefined;
  provs?: readonly number[] | undefined;
  /** Part of a name, mostly. So it never stands in the address. */
  text?: string | undefined;
  /** Only this one. It isn't in the address either. */
  patient?: number | undefined;
  /** With the addresses, in the two reports that leave them out by themselves. */
  addresses?: boolean | undefined;
  options: Readonly<Record<string, unknown>>;
}

export const has = ({ Fields }: Definition, name: Schemas["ReportField"]["Name"]): boolean =>
  Fields.some((one) => one.Name === name);

export const goesByAge = ({ Report }: Definition): boolean => Report === "OutstandingInsClaims";

/** The reports whose windows could show one patient's rows alone. */
export const isByPatient = ({ Report }: Definition): boolean =>
  Report === "DynamicPayPlanOvercharged" || Report === "ProcOverpaid";

/** Good for letters, and too wide for most papers: so their windows ask whether they are wanted. */
const ofAddresses: Readonly<Record<string, readonly string[]>> = {
  NewPatients: ["Preferred", "Address", "Address2", "City", "State", "Zip"],
  ReferralAnalysis: ["Title", "Address", "Address2", "City", "State", "Zip", "Specialty"],
};
export const asksForAddresses = ({ Report }: Definition): boolean => Report in ofAddresses;
/** Without them they are still in files, and among the columns of the list. */
export const isLeftOut = ({ Report }: Definition, { addresses }: Choices, column: string): boolean =>
  !addresses && (ofAddresses[Report]?.includes(column) ?? false);

/** What is chosen there is kept by the page alone. */
export const isOnlyHere = (option: Option): boolean => !isInAddress(option);

/** A text can be a name, so it isn't in the address; conditions are more than an address can hold. */
const isInAddress = ({ Kind }: Option): boolean => Kind !== "Text" && Kind !== "Conditions";

const numbers = (text: string | undefined): readonly number[] | undefined =>
  text && /^\d+(,\d+)*$/.test(text) ? text.split(",").map(Number) : undefined;

/** The value of an option as it was written; nothing where it isn't one that the option takes. */
function read({ Kind, Values }: Option, text: string): unknown {
  switch (Kind) {
    case "YesNo":
      return text === "true" || (text === "false" ? false : undefined);
    case "Choice":
      return Values?.includes(text) ? text : undefined;
    case "Choices": {
      const all = text.split(",");
      return all.every((one) => Values?.includes(one)) ? all : undefined;
    }
    case "Number":
    case "Definition":
      return text.trim() !== "" && Number.isFinite(Number(text)) ? Number(text) : undefined;
    default:
      return numbers(text);
  }
}

const mostDays = 50_000;
/** What is typed for a number of days: nothing where it is empty or 0, `null` where it is no number of days. */
export function daysIn(text: string): number | undefined | null {
  const number = Number(text);
  if (!text.trim() || number === 0) return undefined;
  return /^\d+$/.test(text.trim()) && number <= mostDays ? number : null;
}

/** "30-90", "30-", "-": both may be missing. */
function readOld(text = ""): DaysOld | undefined {
  const found = /^(\d*)-(\d*)$/.exec(text);
  const [min, max] = [daysIn(found?.[1] ?? ""), daysIn(found?.[2] ?? "")];
  return found && min !== null && max !== null ? { min, max } : undefined;
}

const daysOf = ({ min, max }: DaysOld, today: Day) => ({
  ...(max && { DateFrom: addDays(today, -max) }),
  DateTo: addDays(today, -(min ?? 0)),
});

/** Names of the report's own options begin with a capital letter; ours, as `from`, don't. */
export function fromAddress(definition: Definition, address: InAddress): Choices {
  const options: Record<string, unknown> = {};
  for (const option of definition.Options.filter(isInAddress)) {
    const text = address[option.Name];
    const value = text === undefined ? undefined : read(option, text);
    if (value !== undefined) options[option.Name] = value;
  }
  const { asOf } = address;
  return {
    range: has(definition, "DateFrom") ? rangeIn(address) : undefined,
    old: goesByAge(definition) ? readOld(address.old) : undefined,
    asOf: has(definition, "AsOf") && asOf ? rangeIn({ from: asOf, to: asOf })?.from : undefined,
    clinics: has(definition, "ClinicNums") ? numbers(address.clinics) : undefined,
    provs: has(definition, "ProvNums") ? numbers(address.providers) : undefined,
    ...(asksForAddresses(definition) && address.addresses === "1" && { addresses: true }),
    options,
  };
}

/** Every name that the report can have in the address, so that what isn't chosen any more goes away. */
export function toAddress(definition: Definition, choices: Choices): InAddress {
  const list = (all: readonly number[] | undefined) => (all?.length ? all.join(",") : undefined);
  return {
    from: choices.old ? undefined : choices.range?.from,
    to: choices.old ? undefined : choices.range?.to,
    ...(goesByAge(definition) && {
      old: choices.old && `${choices.old.min ?? ""}-${choices.old.max ?? ""}`,
    }),
    asOf: choices.asOf,
    clinics: list(choices.clinics),
    providers: list(choices.provs),
    ...(asksForAddresses(definition) && { addresses: choices.addresses ? "1" : undefined }),
    ...Object.fromEntries(
      definition.Options.filter(isInAddress).map(({ Name }) => {
        const value = choices.options[Name];
        const isNone = value === undefined || value === null || (Array.isArray(value) && value.length === 0);
        return [Name, isNone ? undefined : String(value)];
      }),
    ),
  };
}

const isEmptyText = (value: unknown): boolean => typeof value === "string" && value.trim() === "";

/** These have no days of their own, and can't do without. */
const withoutDefault = new Set(["ProductionIncome", "ProviderPayroll"]);

/** Of Unearned Income each view has questions of its own. With another one the API refuses the report, as it would look right and be wrong. */
const ofViews: Readonly<Record<string, readonly string[]>> = {
  Accounts: ["ClinicNums"],
  Allocation: ["ClinicNums", "ProvNums", "UnearnedTypes", "ExcludeNetZeroFamilies", "ShowProvider"],
  Net: ["ClinicNums", "ProvNums", "UnearnedTypes", "ExcludeNetZeroPatients"],
  LineItems: ["DateFrom", "ClinicNums", "ShowProvider"],
};
/** Whether a question of the report says anything with what is chosen. */
export function counts({ Report }: Pick<Definition, "Report">, { options }: Choices, name: string): boolean {
  if (Report !== "UnearnedIncome" || name === "View") return true;
  return ofViews[String(options.View ?? "Accounts")]?.includes(name) ?? true;
}

/**
 * What is asked of the API. The days of an entry of the menu, and what it has chosen, go before all else. `usual`: the days for a report
 * that has none of its own.
 */
export function requestOf(
  definition: Definition,
  opening: Opening,
  choices: Choices,
  today: Day,
  usual: Range = { from: today, to: today },
): RunRequest {
  const { range, old, asOf, clinics, provs, text, patient, options }: Choices = opening.isFixed
    ? { options: {} }
    : choices;
  const says = (name: string) => counts(definition, choices, name);
  const days =
    opening.days?.(today) ??
    (says("DateFrom") ? range : undefined) ??
    (withoutDefault.has(definition.Report) ? usual : undefined);
  const chosen = Object.fromEntries(
    Object.entries(withNames(definition, { ...opening.options, ...options })).filter(
      ([name, value]) => value !== undefined && value !== null && !isEmptyText(value) && says(name),
    ),
  );
  return {
    ...(old ? daysOf(old, today) : days && { DateFrom: days.from, DateTo: days.to }),
    ...(asOf && { AsOf: asOf }),
    ...(clinics?.length && { ClinicNums: [...clinics] }),
    ...(provs?.length && says("ProvNums") && { ProvNums: [...provs] }),
    ...(text?.trim() && { Text: text.trim() }),
    ...(patient !== undefined && { PatNums: [patient] }),
    ...(Object.keys(chosen).length > 0 && { Options: chosen }),
  };
}

/** Patients stand in some columns by their numbers. Then their names are asked for too. */
const nameFields: Readonly<Record<string, string>> = {
  Guarantor: "GuarantorFullName",
  ReferralPatNum: "ReferralPatientFullName",
};
export const namedBy = (key: string): string | undefined => nameFields[key];
function withNames({ Report }: Definition, options: Choices["options"]): Choices["options"] {
  if (Report !== "PatientsRaw") return options;
  const more = (all: unknown) =>
    Array.isArray(all) ? [...new Set([...all, ...all.flatMap((one) => nameFields[one] ?? [])])] : all;
  return { ...options, Fields: more(options.Fields), ReferralFields: more(options.ReferralFields) };
}
