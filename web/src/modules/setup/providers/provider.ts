// SPDX-License-Identifier: AGPL-3.0-or-later
// A provider while they are edited (FormProvEdit.cs): what stands in the panel, what is refused, and what of it is sent.
import type { Schemas } from "../../../api/types";
import type { ListRows } from "../../../app/lists";
import { orderIn } from "../order";

export type Whole = Schemas["ProviderWhole"];
export type SaveRequest = Schemas["ProviderSaveRequest"];
type Listed = ListRows["Providers"];
export type Numbers = Schemas["ProviderNumbers"];
export type Ident = Schemas["ProviderIdentItem"];

const texts = [
  "Abbr",
  "LName",
  "FName",
  "MI",
  "Suffix",
  "PreferredName",
  "SSN",
  "NationalProvID",
  "MedicaidID",
  "CustomID",
  "TaxonomyCodeOverride",
  "SchedNote",
] as const;
const switches = ["IsSecondary", "IsNotPerson", "IsHidden", "IsHiddenReport", "UsingTIN", "SigOnFile"] as const;
const records = ["Specialty", "FeeSched", "ProvNumBillingOverride", "ClaimFormNum"] as const;
const counts = ["ProvColor", "OutlineColor", "EhrMuStage", "HourlyProdGoalAmt"] as const;

type Fields = Record<(typeof texts)[number], string> &
  Record<(typeof switches)[number], boolean> &
  Record<(typeof records)[number], number | null> &
  Record<(typeof counts)[number], number> & {
    AnesthProvType: number;
    Birthdate: string | null;
    DateTerm: string | null;
    IsErxEnabled: Schemas["ErxEnabledStatus"];
  };
export interface Draft extends Fields {
  numbers: Numbers;
  /** By the number of the clinic. */
  overrides: Readonly<Record<string, Numbers>>;
  isAllClinics: boolean;
  clinics: readonly number[];
  idents: readonly Ident[];
}

export const noNumbers: Numbers = {
  StateLicense: "",
  DEANum: "",
  StateRxID: "",
  StateWhereLicensed: "",
  CareCreditMerchantId: "",
};
export const numberNames: Readonly<Record<keyof Numbers, string>> = {
  DEANum: "DEA Number",
  StateLicense: "State License Number",
  StateRxID: "State Rx ID",
  StateWhereLicensed: "State Where Licensed",
  CareCreditMerchantId: "CareCredit Merch Num",
};

/** The program writes no day as the year 1. */
const dayOf = (date: string | null | undefined): string | null =>
  date && date.slice(0, 4) >= "1880" ? date.slice(0, 10) : null;

/** So many fields of the row, with `none` where it has nothing. */
const pick = <Name extends string, Value extends string | number | boolean>(
  names: readonly Name[],
  row: { readonly [Key in Name]?: Value | null },
  none: Value,
): Record<Name, Value> => Object.fromEntries(names.map((name) => [name, row[name] ?? none])) as Record<Name, Value>;

export function draftOf(whole: Whole | undefined): Draft {
  const row = whole?.Provider ?? {};
  return {
    ...pick<(typeof texts)[number], string>(texts, row, ""),
    ...pick<(typeof switches)[number], boolean>(switches, row, false),
    ...pick<(typeof counts)[number], number>(counts, row, 0),
    Specialty: row.Specialty || null,
    FeeSched: row.FeeSched || null,
    ProvNumBillingOverride: row.ProvNumBillingOverride || null,
    ClaimFormNum: row.ClaimFormNum || null,
    AnesthProvType: row.AnesthProvType ?? 0,
    Birthdate: dayOf(row.Birthdate),
    DateTerm: dayOf(row.DateTerm),
    IsErxEnabled: row.IsErxEnabled ?? "Disabled",
    numbers: whole?.Defaults ?? noNumbers,
    overrides: Object.fromEntries(
      (whole?.ProviderClinics ?? []).map(({ ClinicNum, ...numbers }) => [ClinicNum, { ...noNumbers, ...numbers }]),
    ),
    isAllClinics: whole?.IsAllClinics ?? true,
    clinics: whole?.ClinicNums ?? [],
    idents: whole?.Idents ?? [],
  };
}

const isMerchant = (number: string) => !number.trim() || /^x?\d{16}$/i.test(number.trim());

export function faultOf(
  draft: Draft,
  { providers, own }: { providers: readonly Listed[]; own: number },
): string | null {
  if (!draft.Abbr.trim()) return "Abbreviation not allowed to be blank.";
  if (draft.SSN.includes("-")) return "SSN/TIN not allowed to have dash.";
  if (draft.IsNotPerson && (draft.FName || draft.MI))
    return "When the 'Not a Person' box is checked, the provider may not have a First Name or Middle Initial entered.";
  if (own && draft.ProvNumBillingOverride === own) return "E-claim Billing Prov Override cannot be the same provider.";
  const billing = providers.find(({ ProvNum }) => ProvNum === draft.ProvNumBillingOverride);
  if (billing && !billing.IsNotPerson) return "E-claim Billing Prov Override cannot be a person.";
  if (![draft.numbers, ...Object.values(draft.overrides)].every((one) => isMerchant(one.CareCreditMerchantId)))
    return "Invalid Merchant Id. Merchant Ids must be a 16-digit number.";
  if (draft.idents.some(({ PayorID, IDNumber }) => !PayorID.trim() && !IDNumber.trim()))
    return "A supplemental ID has neither a payor nor a number.";
  return null;
}

const isSame = (one: unknown, other: unknown) => JSON.stringify(one) === JSON.stringify(other);
const isEmpty = (numbers: Numbers) => Object.values(numbers).every((text) => !text.trim());

/** What the API asks before it saves. The Windows app asks the same, one after the other. */
export const questions: Readonly<Record<string, string>> = {
  default_billing_provider: "You are about to hide the default ins billing provider. Continue?",
  clinic_billing_provider: "You are about to hide a clinic ins billing provider. Continue?",
  abbr_in_use: "This abbreviation is already in use by another provider. Continue anyway?",
  future_schedule:
    "If there are any future hours on this provider's schedule, they will be removed. This does not affect scheduled appointments or any other appointments in any way.",
};

/** Of a provider who is there only what was changed. */
export function requestOf(
  draft: Draft,
  first: Draft,
  { number, hasClinics, before }: { number: number | null; hasClinics: boolean; before: number | null },
): SaveRequest {
  const isNew = number === null;
  const names = [
    ...texts,
    ...switches,
    ...records,
    ...counts,
    "AnesthProvType",
    "Birthdate",
    "DateTerm",
    "IsErxEnabled",
  ] as const;
  const Provider = Object.fromEntries(
    names.filter((name) => isNew || !isSame(draft[name], first[name])).map((name) => [name, draft[name]]),
  );
  const ProviderClinics = Object.entries(draft.overrides)
    .filter(([, numbers]) => !isEmpty(numbers))
    .map(([clinic, numbers]) => ({ ClinicNum: Number(clinic), ...numbers }));
  const areClinicsNew =
    hasClinics && (isNew || !isSame([draft.isAllClinics, draft.clinics], [first.isAllClinics, first.clinics]));
  const where = draft.isAllClinics
    ? { IsAllClinics: true }
    : draft.clinics.length === 0
      ? { IsNoClinic: true }
      : { ClinicNums: [...draft.clinics].sort((one, other) => one - other) };
  return {
    ...(!isNew && { ProvNum: number }),
    ...(Object.keys(Provider).length > 0 && { Provider }),
    ...((isNew || !isSame(draft.numbers, first.numbers)) && { Defaults: draft.numbers }),
    ...(hasClinics && !isSame(draft.overrides, first.overrides) && { ProviderClinics }),
    ...(areClinicsNew && where),
    ...(!isSame(draft.idents, first.idents) && { Idents: [...draft.idents] }),
    ...(isNew && before !== null && { InsertBeforeProvNum: before }),
  };
}

export interface Sieve {
  typed: string;
  withHidden: boolean;
  withDeleted: boolean;
}

/** Each word in the abbreviation or one of the names. */
export function providersShown(
  providers: readonly Listed[],
  { typed, withHidden, withDeleted }: Sieve,
): readonly Listed[] {
  const words = typed.toLowerCase().split(/\s+/).filter(Boolean);
  return [...providers]
    .sort((one, other) => one.ItemOrder - other.ItemOrder || one.ProvNum - other.ProvNum)
    .filter(
      (one) =>
        (one.ProvStatus === "Deleted" ? withDeleted : withHidden || !one.IsHidden) &&
        words.every((word) => [one.Abbr, one.LName, one.FName].some((name) => name.toLowerCase().includes(word))),
    );
}

/** The whole list in its new order, after some of it that are shown were put in another one. */
export const orderOf = (all: readonly Listed[], shown: readonly number[]): readonly number[] =>
  orderIn(
    [...all]
      .sort((one, other) => one.ItemOrder - other.ItemOrder || one.ProvNum - other.ProvNum)
      .map(({ ProvNum }) => ProvNum),
    shown,
  );

type Counted = { By: string; Num: number; PatStatus: string; Count: number };
/** Every patient of these, whatever their status: so many get another one when all are moved. */
export const allOf = (items: readonly Counted[], by: "PriProv" | "SecProv", numbers: readonly number[]): number =>
  items.filter((one) => one.By === by && numbers.includes(one.Num)).reduce((sum, { Count }) => sum + Count, 0);

/** Deleted and deceased patients aren't counted in the list. */
export const countOf = (items: readonly Counted[], by: "PriProv" | "SecProv", number: number): number =>
  items
    .filter((one) => one.By === by && one.Num === number && one.PatStatus !== "Deleted" && one.PatStatus !== "Deceased")
    .reduce((sum, { Count }) => sum + Count, 0);

/** The permission that changes a provider: in a dental school an instructor and a student with a user have their own. */
export const rightFor = (
  { IsInstructor, SchoolClassNum }: Pick<Listed, "IsInstructor" | "SchoolClassNum">,
  isOfSchool: boolean,
): "ProviderEdit" | "AdminDentalInstructors" | "AdminDentalStudents" =>
  !isOfSchool
    ? "ProviderEdit"
    : IsInstructor
      ? "AdminDentalInstructors"
      : SchoolClassNum
        ? "AdminDentalStudents"
        : "ProviderEdit";
