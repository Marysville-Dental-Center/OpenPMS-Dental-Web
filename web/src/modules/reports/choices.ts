// SPDX-License-Identifier: AGPL-3.0-or-later
// What somebody chooses for a report: what of it stands in the address, and what is asked of the API. A choice that isn't made is left out;
// the report's own default then counts, and the answer says which it was (`Used`).
import type { Schemas } from "../../api/types";
import type { InAddress } from "../../app/address";
import type { Day } from "../../ui/dates";
import type { Opening } from "./opens";
import { type Range, rangeIn } from "./period";
import type { RunRequest } from "./run";

export type Definition = Pick<Schemas["ReportDefinition"], "Report" | "Fields" | "Options">;
export type Option = Schemas["ReportOption"];

export interface Choices {
  range?: Range | undefined;
  asOf?: Day | undefined;
  /** All when left out. */
  clinics?: readonly number[] | undefined;
  provs?: readonly number[] | undefined;
  /** Part of a name, mostly. So it never stands in the address. */
  text?: string | undefined;
  options: Readonly<Record<string, unknown>>;
}

export const has = ({ Fields }: Definition, name: Schemas["ReportField"]["Name"]): boolean =>
  Fields.some((one) => one.Name === name);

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
    asOf: has(definition, "AsOf") && asOf ? rangeIn({ from: asOf, to: asOf })?.from : undefined,
    clinics: has(definition, "ClinicNums") ? numbers(address.clinics) : undefined,
    provs: has(definition, "ProvNums") ? numbers(address.providers) : undefined,
    options,
  };
}

/** Every name that the report can have in the address, so that what isn't chosen any more goes away. */
export function toAddress(definition: Definition, choices: Choices): InAddress {
  const list = (all: readonly number[] | undefined) => (all?.length ? all.join(",") : undefined);
  return {
    from: choices.range?.from,
    to: choices.range?.to,
    asOf: choices.asOf,
    clinics: list(choices.clinics),
    providers: list(choices.provs),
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
  const { range, asOf, clinics, provs, text, options }: Choices = opening.isFixed ? { options: {} } : choices;
  const days = opening.days?.(today) ?? range ?? (withoutDefault.has(definition.Report) ? usual : undefined);
  const chosen = Object.fromEntries(
    Object.entries({ ...opening.options, ...options }).filter(
      ([, value]) => value !== undefined && value !== null && !isEmptyText(value),
    ),
  );
  return {
    ...(days && { DateFrom: days.from, DateTo: days.to }),
    ...(asOf && { AsOf: asOf }),
    ...(clinics?.length && { ClinicNums: [...clinics] }),
    ...(provs?.length && { ProvNums: [...provs] }),
    ...(text?.trim() && { Text: text.trim() }),
    ...(Object.keys(chosen).length > 0 && { Options: chosen }),
  };
}

/** What somebody must enter before the report can be asked for, in words; nothing when it can. */
export function missingFor({ Report }: Definition, choices: Choices): string | undefined {
  if (Report === "PatientNotes" && !choices.text?.trim()) return "Enter the words to look for in the patients' notes.";
  if (Report === "RawPopulationData" && !(choices.options.BrokenAdjTypes as unknown[] | undefined)?.length)
    return "Choose the adjustment types for broken appointments.";
  return undefined;
}
