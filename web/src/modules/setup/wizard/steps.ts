// SPDX-License-Identifier: AGPL-3.0-or-later
// What the Setup Wizard goes through (SetupWizard.cs and its UserControlSetupWiz...): whether each has what it needs, and what has to be there
// before one goes on from it.

import type { Lists } from "../../../app/lists";
import { defsOf, prefOf } from "../../../app/lists";
import { slug } from "../../../app/places";
import type { Permission } from "../../../app/rights";

export type Known = Lists<"Providers" | "Clinics" | "Operatories" | "FeeScheds" | "Prefs" | "Defs">;
export interface Employee {
  EmployeeNum?: number;
  LName?: string;
  FName?: string;
  IsHidden?: boolean;
}
type Name =
  | "Basic Features"
  | "Providers"
  | "Employees"
  | "Fee Schedules"
  | "Clinics"
  | "Operatories"
  | "Practice Info"
  | "Definitions";
export type Status = "Needs Input" | "OK" | "Optional";

export interface Step {
  name: Name;
  key: string;
  about: string;
  needs?: Permission;
}
const step = (name: Name, about: string, needs?: Permission): Step => ({
  name,
  key: slug(name),
  about,
  ...(needs && { needs }),
});
const all: readonly Step[] = [
  step(
    "Basic Features",
    "Turn features that your office uses on or off. They are the same on all computers.",
    "ShowFeatures",
  ),
  step(
    "Providers",
    "Providers show up in almost every part of the program. Their information has to be up to date, so that claims, reports, procedures, fee schedules and estimates are right.",
    "ProviderEdit",
  ),
  step(
    "Employees",
    "From this list come the profiles of users in Security and the schedules. It also says who can use the Time Clock.",
  ),
  step("Fee Schedules", "Fee schedules say what is charged for each procedure."),
  step(
    "Clinics",
    "With several locations each is a clinic, and can then be chosen everywhere. With the usual clinic of each patient most of it fills itself.",
    "ClinicEdit",
  ),
  step(
    "Operatories",
    "The places where appointments take place, and the columns of the schedule. Normally each chair is one.",
  ),
  step(
    "Practice Info",
    "How one reaches the practice, its billing and pay-to addresses, and the default provider. It stands on most reports, claims, statements and letters.",
  ),
  step(
    "Definitions",
    "Colors, categories and other lists in your own words. These are the ones that most practices look at; Setup > Definitions has all of them.",
    "DefEdit",
  ),
];
export const hasClinics = ({ Prefs }: Known): boolean => prefOf(Prefs, "EasyNoClinics") === "0";
export const stepsOf = (known: Known): readonly Step[] =>
  all.filter(({ name }) => name !== "Clinics" || hasClinics(known));

/** Those of Definitions that are offered here. */
export const definitions = [
  "AccountColors",
  "AdjTypes",
  "AppointmentColors",
  "ApptConfirmed",
  "ApptProcsQuickAdd",
  "AutoNoteCats",
  "BillingTypes",
  "BlockoutTypes",
  "ChartGraphicColors",
  "CommLogTypes",
  "ImageCats",
  "PaymentTypes",
  "ProcCodeCats",
  "RecallUnschedStatus",
  "TxPriorities",
];

// ---- What is missing ----------------------------------------------------------------------------------------------------------------------

type Provider = Known["Providers"][number];
const others = ["hygienist", "assistant", "labtech", "other", "notes", "none"];
/** Whom claims name: neither a hygienist nor anybody that isn't a person. */
function isDentist(row: Provider, { Defs }: Known): boolean {
  const specialty = defsOf(Defs, "ProviderSpecialties", { withHidden: true }).find(
    ({ DefNum }) => DefNum === row.Specialty,
  );
  return !row.IsSecondary && !row.IsNotPerson && !others.includes((specialty?.ItemName ?? "").toLowerCase());
}
const isDefault = (text: string | undefined): boolean => text?.toLowerCase() === "default";
const lacks = (name: string, missing: readonly (string | false)[]): string[] => {
  const some = missing.filter((one) => one !== false);
  return some.length > 0 ? [`${name || "One without a name"}: ${some.join(", ")}`] : [];
};

/** Of a provider's tax number only the provider's own panel tells. */
const ofProviders = (known: Known): string[] =>
  known.Providers.filter(({ IsHidden }) => !IsHidden).flatMap((row) => {
    const dentist = isDentist(row, known);
    if (!dentist && !row.IsSecondary) return [];
    return lacks(row.Abbr || row.LName, [
      !row.Abbr && "Abbreviation",
      !row.LName && "Last Name",
      !row.FName && "First Name",
      dentist && !row.Suffix && "Suffix",
      dentist && !row.NationalProvID && "NPI",
    ]);
  });
const ofEmployees = (rows: readonly Employee[]): string[] =>
  rows
    .filter(({ IsHidden }) => !IsHidden)
    .flatMap((row) => lacks(row.LName || row.FName || "", [!row.LName && "Last Name", !row.FName && "First Name"]));
const ofClinics = ({ Clinics }: Known): string[] =>
  // every clinic: what each still lacks.
  Clinics.filter(({ IsHidden }) => !IsHidden).flatMap((row) =>
    lacks(row.Abbr || row.Description, [
      !row.Abbr && "Abbreviation",
      !row.Description && "Description",
      !row.Phone && "Phone",
      !row.Address && "Address",
    ]),
  );
const ofOperatories = ({ Operatories }: Known): string[] =>
  Operatories.filter(({ IsHidden }) => !IsHidden).flatMap((row) =>
    lacks(row.OpName || row.Abbrev, [!row.OpName && "Name", !row.Abbrev && "Abbreviation"]),
  );

export interface Seen {
  known: Known;
  /** `null`: this user can't read them. */
  employees: readonly Employee[] | null;
  /** The first fee schedule without a fee; `undefined` while nobody knows. */
  empty: string | null | undefined;
}
const listOf = (rows: readonly { IsHidden?: boolean }[]) => rows.some(({ IsHidden }) => !IsHidden);

/** What the list says of each, with what there is to do. `null`: it isn't known. */
export function stateOf({ name }: Step, { known, employees, empty }: Seen): { status: Status; text: string } | null {
  const says = (has: boolean, missing: readonly string[], none: string, fine: string) =>
    !has
      ? { status: "Needs Input" as const, text: none }
      : missing.length > 0
        ? { status: "Needs Input" as const, text: missing.length > 1 ? `${missing[0]}, and more` : (missing[0] ?? "") }
        : { status: "OK" as const, text: fine };
  const count = (rows: readonly { IsHidden?: boolean }[], word: string) =>
    `${rows.filter(({ IsHidden }) => !IsHidden).length} ${word}`;
  const { Providers, Clinics, Operatories, FeeScheds } = known;
  switch (name) {
    case "Basic Features":
      return { status: "Optional", text: "What the practice uses" };
    case "Definitions":
      return { status: "Optional", text: "The program's own lists, in the practice's words" };
    case "Practice Info":
      return { status: "OK", text: "Name, address, billing" };
    case "Providers":
      return says(listOf(Providers), ofProviders(known), "There are none yet", count(Providers, "providers"));
    case "Clinics":
      return says(listOf(Clinics), ofClinics(known), "There are none yet", count(Clinics, "clinics"));
    case "Operatories":
      return says(listOf(Operatories), ofOperatories(known), "There are none yet", count(Operatories, "operatories"));
    case "Employees":
      return (
        employees &&
        says(listOf(employees), ofEmployees(employees), "There are none yet", count(employees, "employees"))
      );
    case "Fee Schedules":
      if (empty === undefined && listOf(FeeScheds)) return null;
      return says(
        listOf(FeeScheds),
        empty ? [`${empty} has no fees`] : [],
        "There are none yet",
        count(FeeScheds, "fee schedules"),
      );
  }
}

const tenDigits = (phone: string): boolean => phone.replace(/\D/g, "").length === 10;
/** What has to be there before one goes on. Skip goes on without it. */
export function unfinished({ name }: Step, { known, employees }: Seen): readonly string[] {
  const visible = <Row extends { IsHidden?: boolean }>(rows: readonly Row[]) => rows.filter((one) => !one.IsHidden);
  const first = (isThere: boolean, text: string) => (isThere ? [] : [text]);
  switch (name) {
    case "Providers": {
      const rows = visible(known.Providers);
      const named = rows.filter(({ FName }) => isDefault(FName)).map(({ Abbr }) => `${Abbr}: First Name`);
      return rows.length > named.length
        ? [...ofProviders(known), ...named]
        : ["You have no valid providers. Add one, or give the default provider a name.", ...ofProviders(known)];
    }
    case "Employees": {
      const rows = visible(employees ?? []);
      const named = rows
        .filter(({ FName, LName }) => isDefault(FName) || isDefault(LName))
        .map(({ LName, FName }) => `${LName}, ${FName}: the name`);
      return [
        ...first(rows.length > named.length, "You have no valid employees. Add one."),
        ...ofEmployees(rows),
        ...named,
      ];
    }
    case "Fee Schedules":
      return first(
        visible(known.FeeScheds).some(({ Description }) => !isDefault(Description)),
        "At least one fee schedule is needed.",
      );
    case "Clinics":
      return [
        ...first(known.Clinics.length > 0, "You have no valid clinics. Add one."),
        ...ofClinics(known),
        // every clinic: what each still lacks.
        ...visible(known.Clinics).flatMap((row) =>
          lacks(row.Abbr, [!row.City && "City", !row.State && "State", !row.Zip && "ZIP"]),
        ),
      ];
    case "Operatories":
      return [...first(listOf(known.Operatories), "You have no valid operatories. Add one."), ...ofOperatories(known)];
    case "Practice Info": {
      const provider = known.Providers.find(
        ({ ProvNum }) => String(ProvNum) === prefOf(known.Prefs, "PracticeDefaultProv"),
      );
      return [
        ...first(tenDigits(prefOf(known.Prefs, "PracticePhone")), "The practice's phone must have exactly ten digits."),
        ...first(tenDigits(prefOf(known.Prefs, "PracticeFax")), "The practice's fax must have exactly ten digits."),
        ...first(!provider || Boolean(provider.FeeSched), "The practice's provider must have a default fee schedule."),
      ];
    }
    default:
      return [];
  }
}
