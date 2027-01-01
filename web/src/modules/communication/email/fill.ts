// SPDX-License-Identifier: AGPL-3.0-or-later
// The fields of a template, such as [NameF] or [ApptDate]. The API tells the facts (`getPatient` with `MessageFacts`), the words are made here as
// the Windows app makes them (EmailPreviewControl.ReplaceTemplateFields and what it calls).
import type { Schemas } from "../../../api/types";
import { type ListRows, type Lists, prefOf } from "../../../app/lists";
import { toHtmlValue, toMarkupValue } from "../../../app/markup/translate";
import { type Day, longDate, monthName, parts, shortDate, timeText } from "../../../ui/dates";

export type FillLists = Lists<"Prefs" | "Clinics" | "Providers" | "Employees" | "Userods">;
type Patient = Schemas["Patient"];
type Facts = Schemas["PatientMessageFacts"];

export interface Filling {
  patient: Patient;
  facts: Facts;
  lists: FillLists;
  /** Who writes. */
  UserNum: number | undefined;
  today: Day;
  zone: (at: number | string) => { day: Day; minutes: number };
  /** What one may not see isn't filled in: its name stays, and the message can't be sent with it. */
  maySee: { Birthdate: boolean; SSN: boolean };
}

const text = (value: string | number | null | undefined): string => String(value ?? "");

// ---- Names -----------------------------------------------------------------------------------------------------------------------------

interface Named {
  LName?: string | undefined;
  FName?: string | undefined;
  MiddleI?: string | undefined;
  Preferred?: string | undefined;
}
const spaced = (...words: readonly (string | undefined)[]) => words.filter(Boolean).join(" ");
const called = ({ Preferred }: Named) => (Preferred ? `'${Preferred}'` : "");
const nameFL = (one: Named) => spaced(one.FName, called(one), one.MiddleI, one.LName);
const nameLF = (one: Named) => [one.LName, spaced(called(one), one.FName, one.MiddleI)].filter(Boolean).join(", ");
/** "Leo M. Demo". */
const nameInList = (one: Named) =>
  spaced(one.Preferred || one.FName, one.MiddleI && `${one.MiddleI.replace(/\.$/, "")}.`, one.LName);

const providerName = (one: ListRows["Providers"] | undefined) =>
  one ? `${one.FName} ${one.LName}${one.Suffix && `, ${one.Suffix}`}` : "";

// ---- The office ------------------------------------------------------------------------------------------------------------------------

/** Ten digits as (503)555-0100, as the practice's records have them. */
const phone = (number: string): string =>
  number.replace(/^(1?)[- ]?\(?(\d{3})\)?[- ]?(\d{3})[- ]?(\d{4})(?!\d)/, "$1($2)$3-$4");

const addressText = (street: string, second: string, city: string, state: string, zip: string) =>
  // "#4" belongs behind the street; anything else has a line of its own.
  `${street}${second && (second.startsWith("#") ? ` ${second}` : `\n${second}`)}\n${city}, ${state} ${zip}`;

function office(prefs: FillLists["Prefs"], clinic: ListRows["Clinics"] | undefined) {
  const pref = (name: string) => prefOf(prefs, name);
  return {
    name: clinic?.Description || pref("PracticeTitle"),
    phone: phone(clinic?.Phone || pref("PracticePhone")),
    fax: phone(clinic?.Fax || pref("PracticeFax")),
    address: clinic?.Address.trim()
      ? addressText(clinic.Address, clinic.Address2, clinic.City, clinic.State, clinic.Zip)
      : addressText(
          pref("PracticeAddress"),
          pref("PracticeAddress2"),
          pref("PracticeCity"),
          pref("PracticeST"),
          pref("PracticeZip"),
        ),
  };
}

// ---- Dates -----------------------------------------------------------------------------------------------------------------------------

/** "Thursday". */
const dayName = (day: Day): string => longDate(day).split(",")[0] ?? "";

/** A date in the practice's format for patients (preference PatientCommunicationDateFormat), which is one of .NET: "d", "dddd, MMMM d". */
export function dateIn(format: string, day: Day): string {
  const { year, month, day: number } = parts(day);
  const inMonth = (from: number, to?: number) => monthName(day).split(" ")[0]?.slice(from, to) ?? "";
  if (format === "D") return longDate(day);
  if (/^[Mm]$/.test(format)) return `${inMonth(0)} ${number}`;
  if (/^[Yy]$/.test(format)) return monthName(day);
  // One letter alone is a format of its own, and one with a time in it is none for a date.
  if (format.length < 2 || /[HhmstfFgzK]/.test(format.replace(/'[^']*'|"[^"]*"|\\./g, ""))) return shortDate(day);
  const pad = (value: number, length: number) => String(value).padStart(length, "0");
  return format.replace(/'([^']*)'|"([^"]*)"|\\(.)|d+|M+|y+/g, (part, one, two, three) => {
    const plain = one ?? two ?? three;
    if (plain !== undefined) return plain;
    const { length } = part;
    if (part.startsWith("y")) return length > 2 ? pad(year, length) : pad(year % 100, length);
    if (part.startsWith("M")) return length > 2 ? inMonth(0, length > 3 ? undefined : 3) : pad(month, length);
    return length > 2 ? dayName(day).slice(0, length > 3 ? undefined : 3) : pad(number, length);
  });
}

// ---- All of them -----------------------------------------------------------------------------------------------------------------------

/** By their names as they are written: with these capitals the Windows app knows them, and no others. */
function exact({ facts, lists, UserNum, today }: Filling): Record<string, string> {
  const { Guarantor: head, Family, ReferredFrom, RecallDateDue } = facts;
  const user = lists.Userods.find((one) => one.UserNum === UserNum);
  const person = user?.ProvNum
    ? lists.Providers.find((one) => one.ProvNum === user.ProvNum)
    : user?.EmployeeNum
      ? lists.Employees.find((one) => one.EmployeeNum === user.EmployeeNum)
      : undefined;
  const doctors = ReferredFrom.filter((one) => one.IsDoctor);
  const referral = (which: "Initial" | "MostRecent", from: (typeof doctors)[number] | undefined) =>
    Object.fromEntries(
      (
        [
          ["ReferralNum", from?.ReferralNum],
          ["NameF", from?.FName],
          ["NameL", from?.LName],
          ["Phone", from?.Telephone],
          ["Address", from?.Address],
          ["Address2", from?.Address2],
          ["City", from?.City],
          ["State", from?.ST],
          ["Zip", from?.Zip],
        ] as const
      ).map(([name, value]) => [`ReferredFromProv${which}${name}`, text(value)]),
    );
  return {
    GuarantorPatNum: text(head?.PatNum),
    GuarantorTitle: text(head?.Title),
    GuarantorNameF: text(head?.FName),
    GuarantorNameL: text(head?.LName),
    GuarantorMiddleInitial: text(head?.MiddleI),
    GuarantorHmPhone: text(head?.HmPhone),
    GuarantorWkPhone: text(head?.WkPhone),
    GuarantorAddress: text(head?.Address),
    GuarantorAddress2: text(head?.Address2),
    GuarantorCity: text(head?.City),
    GuarantorState: text(head?.State),
    GuarantorZip: text(head?.Zip),
    FamilyList: Family.map(nameInList).join(","),
    ...referral("Initial", doctors[0]),
    ...referral("MostRecent", doctors.at(-1)),
    UserNameF: text(person?.FName),
    UserNameL: text(person?.LName),
    UserNameFL: spaced(person?.FName, person?.LName),
    CurrentMonth: monthName(today).split(" ")[0] ?? "",
    // The clinic that is chosen in the Windows app. Here none is, so with clinics the field stays as it is.
    ...(prefOf(lists.Prefs, "EasyNoClinics") === "1" && { ClinicNumCur: "0" }),
    DueDate: shortDate(RecallDateDue),
    URL: prefOf(lists.Prefs, "PatientPortalURL"),
  };
}

/** With any capitals. */
function free({ patient, facts, lists, zone, maySee }: Filling): Record<string, string> {
  const { NextAppointment: visit, ReferredFrom } = facts;
  const provider = (number: number | null | undefined) => lists.Providers.find((one) => one.ProvNum === number);
  const here = office(
    lists.Prefs,
    lists.Clinics.find((one) => patient.ClinicNum && one.ClinicNum === patient.ClinicNum),
  );
  const at = visit ? zone(visit.AptDateTime) : null;
  const arrives = visit?.DateTimeAskedToArrive ? zone(visit.DateTimeAskedToArrive) : at;
  const date = at ? dateIn(prefOf(lists.Prefs, "PatientCommunicationDateFormat"), at.day) : "";
  const time = at ? timeText(at.minutes) : "";
  const born = patient.Birthdate ?? "";
  const source = ReferredFrom[0];
  return {
    FName: text(patient.FName),
    LName: text(patient.LName),
    LNameLetter: text(patient.LName).slice(0, 1).toUpperCase(),
    NameF: text(patient.FName),
    NameFL: nameFL(patient),
    NameLF: nameLF(patient),
    NamePreferredOrFirst: patient.Preferred?.trim() ? patient.Preferred : text(patient.FName),
    PatNum: text(patient.PatNum),
    ChartNumber: text(patient.ChartNumber),
    HmPhone: text(patient.HmPhone),
    WkPhone: text(patient.WkPhone),
    WirelessPhone: text(patient.WirelessPhone),
    Gender: text(patient.Gender),
    PatientGenderMF: patient.Gender === "Male" ? "M" : patient.Gender === "Female" ? "F" : "",
    Email: text(patient.Email),
    ProvNum: text(patient.PriProv ?? 0),
    ClinicNum: text(patient.ClinicNum ?? 0),
    ...(maySee.Birthdate && { Birthdate: shortDate(born), Birthdate_yyyyMMdd: born.replaceAll("-", "") }),
    ...(maySee.SSN && { SSN: text(patient.SSN) }),
    Address: text(patient.Address),
    Address2: text(patient.Address2),
    City: text(patient.City),
    State: text(patient.State),
    Zip: text(patient.Zip),
    MonthlyCardsOnFile: facts.MonthlyCardsOnFile,
    PatientTitle: text(patient.Title),
    PatientMiddleInitial: text(patient.MiddleI),
    PatientPreferredName: text(patient.Preferred),
    PrimaryProviderNameFLSuffix: providerName(provider(patient.PriProv)),
    ReferredFromProvNameFL: source ? spaced(source.FName, source.LName) : "",
    ApptDate: date,
    date,
    ApptTime: time,
    time,
    ApptDayOfWeek: at ? dayName(at.day) : "",
    ProvName: providerName(provider(visit?.ProvNum)),
    ProvAbbr: text(provider(visit?.ProvNum)?.Abbr),
    ApptTimeAskedArrive: arrives ? timeText(arrives.minutes) : "",
    ApptProcsList: (visit?.Procedures ?? [])
      .map((one) => `${shortDate(one.ProcDate)} ${one.ProcCode} ${one.Descript}`)
      .join("\n"),
    OfficePhone: here.phone,
    OfficeFax: here.fax,
    OfficeName: here.name,
    OfficeAddress: here.address,
  };
}

/**
 * Fills in what is known, all in one go: a name that has a field's name in it is never filled in itself. Other brackets stay. In a formatted text
 * (`kind`) a value shows as it is and is never a mark.
 */
export function filler(filling: Filling): (template: string, kind?: Schemas["EmailType"]) => string {
  const byName = new Map(Object.entries(exact(filling)));
  const byWord = new Map(Object.entries(free(filling)).map(([name, value]) => [name.toLowerCase(), value]));
  return (template, kind = "Regular") => {
    const text = template.replace(/\r\n?/g, "\n");
    return text.replace(/\[(\w+)\]/g, (whole, name: string, at: number) => {
      const value = byName.get(name) ?? byWord.get(name.toLowerCase());
      if (value === undefined) return whole;
      return kind === "Html"
        ? toMarkupValue(value, text.slice(0, at))
        : kind === "RawHtml"
          ? toHtmlValue(value)
          : value;
    });
  };
}

/** Whether there is anything to fill in, so that nothing is read in vain. */
export const hasFields = (...texts: readonly string[]): boolean => texts.some((one) => /\[\w+\]/.test(one));

/** The sentence about a field that one may not see and that still stands there by its name. Null: there is none. */
export function hiddenIn(words: string, maySee: Filling["maySee"]): string | null {
  const names = [
    !maySee.Birthdate && /\[birthdate(?:_yyyymmdd)?\]/i.test(words) && "the birth date",
    !maySee.SSN && /\[ssn\]/i.test(words) && "the Social Security number",
  ].filter(Boolean);
  return names.length > 0
    ? `This text names ${names.join(" and ")}, which you may not see. Ask somebody who may, or take it out.`
    : null;
}
