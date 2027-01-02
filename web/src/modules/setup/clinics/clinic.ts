// SPDX-License-Identifier: AGPL-3.0-or-later
// A clinic as its panel has it, what it can't be saved with, and what of it is sent.
import type { Schemas } from "../../../api/types";
import type { ListRows } from "../../../app/lists";

export type Clinic = ListRows["Clinics"];
type Whole = Schemas["ClinicWhole"];
type Request = Schemas["ClinicSaveRequest"];

const texts = [
  "Abbr",
  "Description",
  "Phone",
  "Fax",
  "Address",
  "Address2",
  "City",
  "State",
  "Zip",
  "BillingAddress",
  "BillingAddress2",
  "BillingCity",
  "BillingState",
  "BillingZip",
  "PayToAddress",
  "PayToAddress2",
  "PayToCity",
  "PayToState",
  "PayToZip",
  "BankNumber",
  "SchedNote",
  "TimeZone",
  "EmailAliasOverride",
] as const;
const yesNo = ["IsMedicalOnly", "UseBillAddrOnClaims", "IsInsVerifyExcluded", "HasProcOnRx", "IsHidden"] as const;

type Texts = Record<(typeof texts)[number], string>;
type YesNo = Record<(typeof yesNo)[number], boolean>;
export interface Draft extends Texts, YesNo {
  DefaultPlaceService: NonNullable<Clinic["DefaultPlaceService"]>;
  DefaultProv: number | null;
  EmailAddressNum: number | null;
  Region: number | null;
  ExternalID: string;
  /** Who bills the insurance: the practice's provider, the treating one, or one alone. */
  billing: "practice" | "treating" | "one";
  billingProv: number | null;
  specialties: readonly number[];
  /** 0: the practice's. */
  billingType: number | null;
  isBenefitToPatient: boolean;
  autoReceive: "practice" | "on" | "off";
  /** Only while the practice has a connection to the medical laboratory. */
  MedLabAccountNum: string;
}

/** `zone`: the practice's. As in the window, a clinic without one shows it, and gets it with the next save. */
export function draftOf(
  whole: Whole | undefined,
  start: { isMedical: boolean; hasRxProc: boolean; zone?: string },
): Draft {
  const clinic: Schemas["Clinic"] = whole?.Clinic ?? {
    IsMedicalOnly: start.isMedical,
    HasProcOnRx: start.hasRxProc,
  };
  const { InsBillingProv = null } = clinic;
  return {
    ...(Object.fromEntries(texts.map((name) => [name, clinic[name] ?? ""])) as Texts),
    ...(Object.fromEntries(yesNo.map((name) => [name, clinic[name] ?? false])) as YesNo),
    TimeZone: clinic.TimeZone || (start.zone ?? ""),
    DefaultPlaceService: clinic.DefaultPlaceService ?? "Office",
    DefaultProv: clinic.DefaultProv ?? null,
    EmailAddressNum: clinic.EmailAddressNum ?? null,
    Region: clinic.Region ?? null,
    ExternalID: clinic.ExternalID ? String(clinic.ExternalID) : "",
    billing: InsBillingProv === -1 ? "treating" : InsBillingProv ? "one" : "practice",
    billingProv: InsBillingProv && InsBillingProv > 0 ? InsBillingProv : null,
    specialties: whole?.SpecialtyDefNums ?? [],
    billingType: whole?.DefaultBillingType ?? null,
    isBenefitToPatient: whole?.IsBenefitToPatient ?? false,
    autoReceive: whole?.AutoReceiveNoAssign == null ? "practice" : whole.AutoReceiveNoAssign ? "on" : "off",
    MedLabAccountNum: whole?.MedLabAccountNum ?? "",
  };
}

const isTen = (phone: string): boolean => /^(\d{10})?$/.test(phone.replace(/[() -]/g, ""));

/** `others`: all clinics but this one. Who may not be hidden, the server knows. */
export function clinicFault(draft: Draft, others: readonly Clinic[]): string | null {
  const abbr = draft.Abbr.trim().toLowerCase();
  if (!draft.Description.trim()) return "Description cannot be blank.";
  if (!abbr) return "Abbreviation cannot be blank.";
  if (draft.billing === "one" && !draft.billingProv) return "You must select a provider who bills the insurance.";
  if (!draft.IsHidden && others.some((one) => !one.IsHidden && one.Abbr.toLowerCase() === abbr))
    return "Abbreviation already exists.";
  if (!isTen(draft.Phone)) return "Invalid phone: it has 10 digits.";
  if (!isTen(draft.Fax)) return "Invalid fax: it has 10 digits.";
  if (!/^\d{0,15}$/.test(draft.ExternalID.trim())) return "The External ID must be a number.";
  if (!/^[A-Za-z0-9.@]*$/.test(draft.EmailAliasOverride.trim()))
    return "The Email Alias Override can only contain letters, numbers, period (.), and the at sign (@).";
  return null;
}

/** All members as the API has them. */
function wholeOf(draft: Draft): { Clinic: Record<string, unknown>; more: Record<string, unknown> } {
  return {
    Clinic: {
      ...Object.fromEntries(texts.map((name) => [name, draft[name].trim()])),
      ...Object.fromEntries(yesNo.map((name) => [name, draft[name]])),
      DefaultPlaceService: draft.DefaultPlaceService,
      DefaultProv: draft.DefaultProv,
      EmailAddressNum: draft.EmailAddressNum,
      Region: draft.Region,
      ExternalID: Number(draft.ExternalID) || 0,
      InsBillingProv: { practice: null, treating: -1, one: draft.billingProv }[draft.billing],
    },
    more: {
      SpecialtyDefNums: [...draft.specialties],
      DefaultBillingType: draft.billingType,
      IsBenefitToPatient: draft.isBenefitToPatient,
      AutoReceiveNoAssign: { practice: null, on: true, off: false }[draft.autoReceive],
      MedLabAccountNum: draft.MedLabAccountNum.trim(),
    },
  };
}
const different = (now: Record<string, unknown>, before: Record<string, unknown>) =>
  Object.fromEntries(
    Object.entries(now).filter(([name, value]) => JSON.stringify(value) !== JSON.stringify(before[name])),
  );

/** Only what was changed; of a new one also its names. `zone`: the one that is stored. */
export function requestOf(draft: Draft, first: Draft, ClinicNum: number | undefined, zone = first.TimeZone): Request {
  const [now, before] = [wholeOf(draft), wholeOf(first)];
  const changed = different(now.Clinic, { ...before.Clinic, TimeZone: zone });
  // What a new one begins with is said, since the server would take the practice's.
  const own = ClinicNum
    ? changed
    : { ...changed, Abbr: now.Clinic.Abbr, Description: now.Clinic.Description, HasProcOnRx: draft.HasProcOnRx };
  return {
    ...(ClinicNum && { ClinicNum }),
    ...(Object.keys(own).length > 0 && { Clinic: own }),
    ...different(now.more, before.more),
  };
}

const byText = new Intl.Collator("en", { sensitivity: "base", numeric: true });
/** Not a clinic: its patients are those who have none. */
export const headquarters = {
  ClinicNum: 0,
  Abbr: "HQ",
  Description: "Headquarters: patients without a clinic",
  City: "",
  IsHidden: false,
} as Clinic;

/** In the practice's own order, or by their abbreviations. */
export const inTurn = (all: readonly Clinic[], isAlphabetical: boolean): readonly Clinic[] =>
  all.toSorted(
    (one, other) =>
      (isAlphabetical ? byText.compare(one.Abbr, other.Abbr) : one.ItemOrder - other.ItemOrder) ||
      byText.compare(one.Description, other.Description) ||
      one.ClinicNum - other.ClinicNum,
  );

type Count = { By: string; Num: number; PatStatus: string; Count: number };
const notCounted = new Set(["NonPatient", "Archived", "Deleted", "Deceased"]);
/** The patients of a clinic as its list counts them, or each one, as a move takes them. */
export const patientsOf = (items: readonly Count[], clinic: number, isEach = false): number =>
  items
    .filter(({ By, Num, PatStatus }) => By === "Clinic" && Num === clinic && (isEach || !notCounted.has(PatStatus)))
    .reduce((sum, one) => sum + one.Count, 0);

const zones: Readonly<Record<string, string>> = {
  "America/New_York": "Eastern Standard Time",
  "America/Detroit": "Eastern Standard Time",
  "America/Indiana/Indianapolis": "US Eastern Standard Time",
  "America/Chicago": "Central Standard Time",
  "America/Denver": "Mountain Standard Time",
  "America/Boise": "Mountain Standard Time",
  "America/Phoenix": "US Mountain Standard Time",
  "America/Los_Angeles": "Pacific Standard Time",
  "America/Anchorage": "Alaskan Standard Time",
  "Pacific/Honolulu": "Hawaiian Standard Time",
  "America/Halifax": "Atlantic Standard Time",
  "America/St_Johns": "Newfoundland Standard Time",
  "America/Toronto": "Eastern Standard Time",
  "America/Winnipeg": "Central Standard Time",
  "America/Edmonton": "Mountain Standard Time",
  "America/Vancouver": "Pacific Standard Time",
};
/** What Windows calls the practice's zone; nothing for one that isn't in the list. */
export const zoneName = (zone: string | undefined): string | undefined => (zone ? zones[zone] : undefined);

/** The names that Windows gives the time zones, since other programs read them. */
export const timeZones: readonly { value: string; text: string }[] = [
  { value: "Eastern Standard Time", text: "Eastern Time (US & Canada)" },
  { value: "Central Standard Time", text: "Central Time (US & Canada)" },
  { value: "Mountain Standard Time", text: "Mountain Time (US & Canada)" },
  { value: "US Mountain Standard Time", text: "Arizona" },
  { value: "Pacific Standard Time", text: "Pacific Time (US & Canada)" },
  { value: "Alaskan Standard Time", text: "Alaska" },
  { value: "Hawaiian Standard Time", text: "Hawaii" },
  { value: "Atlantic Standard Time", text: "Atlantic Time (Canada)" },
  { value: "Newfoundland Standard Time", text: "Newfoundland" },
];
