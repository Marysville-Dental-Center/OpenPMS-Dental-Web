// SPDX-License-Identifier: AGPL-3.0-or-later
// What is known of a contact besides the number: what may be entered, and what of it is sent. Only what was changed is, so that nobody
// takes back what somebody else has entered meanwhile (CommContactEdit of the Windows app).
import type { Schemas } from "../../api/types";
import type { Day } from "../../ui/dates";
import type { Contact } from "./words";

export type Update = Schemas["CommContactUpdate"];

export const genders = ["Female", "Male", "Unknown"] as const;

export interface Details {
  FName: string;
  LName: string;
  Preferred: string;
  Email: string;
  Birthdate: Day | null;
  Gender: (typeof genders)[number] | "";
  Address: string;
  Address2: string;
  City: string;
  State: string;
  Zip: string;
  ReferralSource: string;
}
export type Field = keyof Details;

export const labels: Readonly<Record<Field, string>> = {
  FName: "First name",
  LName: "Last name",
  Preferred: "Goes by",
  Email: "Email",
  Birthdate: "Date of birth",
  Gender: "Gender",
  Address: "Address",
  Address2: "Address line 2",
  City: "City",
  State: "State",
  Zip: "ZIP",
  ReferralSource: "How they heard of us",
};
export const fields = Object.keys(labels) as readonly Field[];

export function detailsOf(contact: Contact): Details {
  const text = (value: string | null | undefined) => value ?? "";
  return {
    FName: text(contact.FName),
    LName: text(contact.LName),
    Preferred: text(contact.Preferred),
    Email: text(contact.Email),
    Birthdate: contact.Birthdate ?? null,
    Gender: contact.Gender ?? "",
    Address: text(contact.Address),
    Address2: text(contact.Address2),
    City: text(contact.City),
    State: text(contact.State),
    Zip: text(contact.Zip),
    ReferralSource: text(contact.ReferralSource),
  };
}

const most = 100;
const limited: readonly Field[] = ["FName", "LName", "Preferred", "Address", "Address2", "City", "ReferralSource"];

function isEmail(text: string): boolean {
  const [name, domain, ...more] = text.split("@");
  return (
    Boolean(name && domain) &&
    more.length === 0 &&
    text.length <= 255 &&
    /^[^\s.][^\s]*\.[^\s]*[^\s.]$/.test(domain ?? "") &&
    !/\s/.test(text)
  );
}

/** What is wrong with the fields, by their names; empty when they can be saved. */
export function faultsIn(details: Details, today: Day): Partial<Record<Field, string>> {
  const faults: Partial<Record<Field, string>> = {};
  for (const field of limited)
    if (String(details[field] ?? "").trim().length > most)
      faults[field] = `${labels[field]} is at most ${most} characters.`;
  const email = details.Email.trim();
  if (email && !isEmail(email))
    faults.Email = "The email address needs one @ and a domain with a dot, for example name@example.com.";
  const { Birthdate } = details;
  if (Birthdate && (Birthdate < "1900-01-01" || Birthdate > today))
    faults.Birthdate = "The date of birth must be between 1900 and today.";
  if (details.State.trim() && !/^[A-Za-z]{2}$/.test(details.State.trim()))
    faults.State = "The state is two letters, for example WA.";
  if (details.Zip.trim() && !/^\d{5}(-\d{4})?$/.test(details.Zip.trim()))
    faults.Zip = "The ZIP code is 5 digits or ZIP+4 (12345-6789).";
  return faults;
}

/** Only what differs from the contact. What was emptied is sent as nothing. */
export function updateOf(details: Details, contact: Contact): Update {
  const before = detailsOf(contact);
  const clean = (field: Field, value: string | null) => {
    const text = (value ?? "").trim();
    return field === "State" ? text.toUpperCase() : text;
  };
  return Object.fromEntries(
    fields
      .map((field) => [field, clean(field, details[field]), (before[field] ?? "").trim()] as const)
      .filter(([, now, was]) => now !== was)
      .map(([field, now]) => [field, now || null]),
  );
}

/** Two years ahead at most, and not in the past. */
export function followUpFault(at: string, now: number): string | undefined {
  const time = Date.parse(at);
  const latest = new Date(now);
  latest.setUTCFullYear(latest.getUTCFullYear() + 2);
  return time < now || time > latest.getTime() ? "The follow-up must be between now and two years ahead." : undefined;
}
