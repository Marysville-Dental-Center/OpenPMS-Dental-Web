// SPDX-License-Identifier: AGPL-3.0-or-later
// The practice's own texts with their fields filled in: [NameF], [date], [ClinicPhone] and so on (PatComm.BuildAppointmentMessage,
// MessageTagReplacer.cs). A value is never looked through for fields itself, whatever a patient is called.
import type { ListRows, Lists } from "../../../app/lists";
import { isPrefOn, prefOf } from "../../../app/lists";
import { type Day, parts, timeText, weekday } from "../../../ui/dates";
import { minutesOf } from "../book/answers";

export type MessageLists = Lists<"Prefs" | "Clinics" | "Providers">;
type Clinic = ListRows["Clinics"] | undefined;

const months = "January February March April May June July August September October November December".split(" ");
const days = "Sunday Monday Tuesday Wednesday Thursday Friday Saturday".split(" ");
const two = (number: number) => String(number).padStart(2, "0");

/** A day as the practice writes it to patients: "dddd, MMMM d". Without a format, or with one that is none, 1/12/2027. */
export function dayIn(day: Day, format: string): string {
  const { year, month, day: number } = parts(day);
  const name = days[weekday(day)] ?? "";
  const monthName = months[month - 1] ?? "";
  const words: Record<string, string> = {
    d: String(number),
    dd: two(number),
    ddd: name.slice(0, 3),
    dddd: name,
    M: String(month),
    MM: two(month),
    MMM: monthName.slice(0, 3),
    MMMM: monthName,
    yy: two(year % 100),
    yyyy: String(year),
  };
  // A letter alone is one of the usual forms.
  if (format.length <= 1)
    return format === "D" ? `${name}, ${monthName} ${number}, ${year}` : `${month}/${number}/${year}`;
  return format.replace(/'([^']*)'|"([^"]*)"|\\(.)|(d{1,4}|M{1,4}|y{2,4})/g, (found, one, other, letter, token) =>
    token ? (words[token === "yyy" ? "yyyy" : token] ?? found) : (one ?? other ?? letter ?? ""),
  );
}

/** (503)555-0101 */
export const phoneText = (text: string): string => text.replace(/^1?(\d{3})(\d{3})(\d{4})$/, "($1)$2-$3");

function addressText(one: Record<"Address" | "Address2" | "City" | "State" | "Zip", string>): string {
  return [one.Address, one.Address2, `${one.City}, ${one.State} ${one.Zip}`].filter(Boolean).join("\r\n");
}

/** The name and the address that the law wants in an email to many. */
function postalAddress(clinic: Clinic, { Prefs }: MessageLists): string {
  const own = clinic && { ...clinic };
  if (own && [own.Address, own.City, own.Zip].some((text) => text.trim()))
    return `${own.Description}\r\n${addressText(own)}`;
  const pref = (name: string) => prefOf(Prefs, name);
  const practice = {
    Address: pref("PracticeAddress"),
    Address2: pref("PracticeAddress2"),
    City: pref("PracticeCity"),
    State: pref("PracticeST"),
    Zip: pref("PracticeZip"),
  };
  return `${pref("PracticeTitle")}\r\n${addressText(practice)}`;
}

const disclaimerOf = ({ Prefs }: MessageLists): string =>
  isPrefOn(Prefs, "EmailDisclaimerIsOn") ? prefOf(Prefs, "EmailDisclaimerTemplate") : "";

export interface Visit {
  /** When it begins. */
  AptDateTime: string | null;
  /** The patient is asked to come earlier: then that is the time to say. */
  DateTimeAskedToArrive: string | null;
  ClinicNum: number | null;
  ProvNum: number | null;
}
export interface Named {
  FName: string;
  Preferred: string;
  ClinicNum: number | null;
}

const clinicOf = (visit: Visit, who: Named, { Clinics }: MessageLists): Clinic =>
  Clinics.find((one) => one.ClinicNum === (visit.ClinicNum || who.ClinicNum));

/** `more`: fields of this kind of message alone, [FamilyApptList]. */
export function filled(
  template: string,
  who: Named,
  visit: Visit,
  lists: MessageLists,
  more: Readonly<Record<string, string>> = {},
): string {
  const { Prefs, Providers } = lists;
  const clinic = clinicOf(visit, who, lists);
  const provider = Providers.find((one) => one.ProvNum === visit.ProvNum);
  const practicePhone = phoneText(prefOf(Prefs, "PracticePhone"));
  const officeName = clinic?.Description || prefOf(Prefs, "PracticeTitle");
  const officePhone = phoneText(clinic?.Phone || "") || practicePhone;
  const time = visit.DateTimeAskedToArrive ?? visit.AptDateTime;
  // These whatever their capitals are.
  const common: Record<string, string> = {
    namef: who.FName,
    namefl: who.FName,
    namepreferredorfirst: who.Preferred || who.FName,
    clinicname: officeName,
    officename: officeName,
    clinicphone: officePhone,
    officephone: officePhone,
    practicename: prefOf(Prefs, "PracticeTitle"),
    practicephone: practicePhone,
    provname: provider ? `${provider.FName} ${provider.LName}${provider.Suffix ? `, ${provider.Suffix}` : ""}` : "",
    provabbr: provider?.Abbr ?? "",
  };
  const exact: Record<string, string> = {
    ...more,
    date: time ? dayIn(time.slice(0, 10), prefOf(Prefs, "PatientCommunicationDateFormat")) : "",
    time: time ? timeText(minutesOf(time)) : "",
  };
  const withDisclaimer = template.replace(/\[EmailDisclaimer\]/gi, () =>
    disclaimerOf(lists).replace(/\[PostalAddress\]/gi, "[\u0000PostalAddress]"),
  );
  return withDisclaimer.replace(/\[([^[\]]+)\]/g, (found, name: string) => {
    if (name === "\u0000PostalAddress") return postalAddress(clinic, lists);
    return exact[name] ?? common[name.toLowerCase()] ?? found;
  });
}

/** One line for each visit of a family. */
export const familyLine = (who: Named, visit: Visit, lists: MessageLists): string =>
  filled("[NameF]:  [date] at [time]", who, visit, lists);

/** Below an email to many, where the practice has it so. */
export function withPostalAddress(body: string, clinic: number | null, lists: MessageLists): string {
  const disclaimer = disclaimerOf(lists);
  if (!disclaimer) return body;
  const at = lists.Clinics.find((one) => one.ClinicNum === clinic);
  return `${body}\r\n\r\n\r\n${disclaimer.replace(/\[PostalAddress\]/gi, () => postalAddress(at, lists))}`;
}
