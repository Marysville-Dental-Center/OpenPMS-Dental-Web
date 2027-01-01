// SPDX-License-Identifier: AGPL-3.0-or-later
// Names, dates and amounts in words. It writes what the API says and decides nothing.
import type { Schemas } from "../../api/types";
import { nameOf } from "../../app/patient";
import { addDays, addMonths, type Day, shortDate, timeText } from "../../ui/dates";
import type { Lists } from "./lists";

type Interval = Schemas["Interval"];

interface Named {
  LName?: string;
  FName?: string;
  MiddleI?: string;
  Preferred?: string;
}

/** Sample, 'Annie' Anna B */
export const nameLF = ({ LName = "", FName = "", MiddleI = "", Preferred = "" }: Named): string =>
  nameOf({ LName, FName, MiddleI, Preferred });

/** Anna 'Annie' B Sample */
export const nameFL = ({ LName, FName, MiddleI, Preferred }: Named): string =>
  [FName, Preferred && `'${Preferred}'`, MiddleI, LName].filter(Boolean).join(" ");

/** 03/09/2027. A day before 1880 stands for none. */
export const date = (day: Day | null | undefined): string => (day && day >= "1880" ? shortDate(day) : "");

/** The date and the time of day of a stamp, as the practice's clock had it. */
export const dateTime = (stamp: string | null | undefined): string =>
  stamp
    ? `${date(stamp.slice(0, 10))} ${timeText(Number(stamp.slice(11, 13)) * 60 + Number(stamp.slice(14, 16)))}`
    : "";

/** Before today. */
export const isPast = (day: Day | null | undefined, today: Day): boolean =>
  Boolean(day && day >= "1880" && day < today);

const money = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
const whole = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });
/** $1,200.50 */
export const amount = (dollars: number): string => money.format(dollars);
/** $1,500 */
export const wholeAmount = (dollars: number): string => whole.format(dollars);

/** What somebody typed as an amount; as it is when it isn't one. */
export function typedAmount(text: string): string {
  const number = Number(text.replaceAll(/[$,\s]/g, ""));
  return text.trim() && Number.isFinite(number) ? amount(number) : text;
}

/** 7y 3m, and from 18 years on 18. */
export function age({ AgeYears, AgeMonths }: { AgeYears?: number | null; AgeMonths?: number | null }): string {
  if (AgeYears === null || AgeYears === undefined) return "";
  return AgeYears < 18 ? `${AgeYears}y ${AgeMonths ?? 0}m` : String(AgeYears);
}

/** 6m1d */
export const interval = ({ Years, Months, Weeks, Days }: Interval = {}): string =>
  [Years && `${Years}y`, Months && `${Months}m`, Weeks && `${Weeks}w`, Days && `${Days}d`].filter(Boolean).join("");

export const later = (day: Day, { Years = 0, Months = 0, Weeks = 0, Days = 0 }: Interval): Day =>
  addDays(addMonths(day, Years * 12 + Months), Weeks * 7 + Days);

/** xxx-xx-1234. The API has masked it, or not; here it only gets its dashes, where nine signs are an American number. */
export const ssn = (text: string): string =>
  /^(\d{9}|x{5}\d{4})$/.test(text) ? `${text.slice(0, 3)}-${text.slice(3, 5)}-${text.slice(5)}` : text;

/** (503)555-0101 from ten digits; anything else as it is stored. */
export const phone = (text: string): string => text.replace(/^(\d{3})(\d{3})(\d{4})$/, "($1)$2-$3");

const languages = new Intl.DisplayNames("en-US", { type: "language", fallback: "none" });
/** "spa" is Spanish. What is no such code stays as it is stored. */
export function language(stored: string): string {
  if (!/^[a-z]{3}$/i.test(stored)) return stored;
  return languages.of(stored) ?? stored;
}

const pronouns: Record<Schemas["PronounPreferred"], string> = {
  None: "None",
  HeHim: "He/Him",
  SheHer: "She/Her",
  TheyThem: "They/Them",
};
export const pronoun = (one: Schemas["PronounPreferred"] = "None"): string => pronouns[one];

/** "WirelessPh" is "Wireless Ph", "LifePartner" is "Life Partner". */
export const spaced = (name: string): string => name.replaceAll(/(?<=[a-z])(?=[A-Z])/g, " ");

/** Blank where nobody knows. */
export const gender = (one: Schemas["PatientGender"] | undefined): string => (one === "Unknown" ? "" : (one ?? ""));

const guardians: Record<Schemas["GuardianRelationship"], string> = {
  None: "",
  Brother: "(br)",
  CareGiver: "(cg)",
  Child: "(c)",
  Father: "(d)",
  FosterChild: "(fc)",
  Friend: "(f)",
  Grandchild: "(gc)",
  Grandfather: "(gf)",
  Grandmother: "(gm)",
  Grandparent: "(gp)",
  Guardian: "(g)",
  LifePartner: "(lp)",
  Mother: "(m)",
  Other: "(o)",
  Parent: "(p)",
  Self: "(se)",
  Sibling: "(sb)",
  Sister: "(ss)",
  Sitter: "(s)",
  Spouse: "(sp)",
  Stepchild: "(sc)",
  Stepfather: "(sf)",
  Stepmother: "(sm)",
};
export const guardian = (one: Schemas["GuardianRelationship"] = "None"): string => guardians[one];

const hidden = (text: string, isHidden: boolean | undefined) => (isHidden ? `${text} (hidden)` : text);

/** "None" when there is none, blank when it is gone. */
export function provider(lists: Lists, ProvNum: number | null | undefined): string {
  if (!ProvNum) return "None";
  const row = lists.find("Providers", "ProvNum", ProvNum);
  if (!row) return "";
  const first = lists.isOn("EasyHideDentalSchools") ? row.Abbr : row.ProvNum;
  return hidden(`${first}- ${[row.LName, row.FName].filter(Boolean).join(", ")}`, row.IsHidden);
}

export function billingType(lists: Lists, DefNum: number | null | undefined): string {
  const row = lists.definition(DefNum);
  return row ? hidden(row.ItemName, row.IsHidden) : "";
}

export function feeSchedule(lists: Lists, FeeSchedNum: number | null | undefined): string {
  const row = lists.find("FeeScheds", "FeeSchedNum", FeeSchedNum);
  return row ? hidden(row.Description, row.IsHidden) : "";
}

export const clinic = (lists: Lists, ClinicNum: number | null | undefined): string =>
  lists.find("Clinics", "ClinicNum", ClinicNum)?.Abbr ?? "";

/** Who somebody is that the answer names by number: of the family, or beside it. */
export function personOf(
  { Family, OtherPatients, SuperFamilyMembers = [] }: Schemas["FamilyModule"],
  PatNum: number | null | undefined,
): Named | undefined {
  if (!PatNum) return undefined;
  return [...Family.Members, ...OtherPatients, ...SuperFamilyMembers].find((one) => one.PatNum === PatNum);
}
