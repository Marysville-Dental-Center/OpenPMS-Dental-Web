// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { addressChoices, type FromLists, fromFor } from "./from";
import { dayIn, familyLine, filled, type MessageLists, withPostalAddress } from "./message";

const prefs = (more: Record<string, string> = {}) =>
  Object.entries({
    PracticeTitle: "Sample Dental",
    PracticePhone: "5035550100",
    PracticeAddress: "1 Invented St",
    PracticeCity: "Nowhere",
    PracticeST: "OR",
    PracticeZip: "00000",
    PatientCommunicationDateFormat: "ddd, MMM d",
    ...more,
  }).map(([PrefName, ValueString]) => ({ PrefName, ValueString }));
const clinic = {
  ClinicNum: 3,
  Description: "Example Branch",
  Phone: "5035550133",
  Address: "",
  Address2: "",
  City: "",
  State: "",
  Zip: "",
  EmailAddressNum: 2,
  EmailAliasOverride: "Example Branch",
};
const lists = (more: Record<string, string> = {}) =>
  ({
    Prefs: prefs(more),
    Clinics: [clinic],
    Providers: [{ ProvNum: 1, FName: "Kim", LName: "Muster", Suffix: "DDS", Abbr: "KM" }],
  }) as unknown as MessageLists;
const who = { FName: "Anna", Preferred: "Annie", ClinicNum: null };
const visit = {
  AptDateTime: "2027-01-12T09:00:00-08:00",
  DateTimeAskedToArrive: null,
  ClinicNum: null,
  ProvNum: 1,
};

test("the fields of a message, whatever their capitals are; the day and the time only as they are written", () => {
  expect(
    filled("Hello [namef] ([NamePreferredOrFirst]), [date] at [time], [ProvName] ([ProvAbbr])", who, visit, lists()),
  ).toBe("Hello Anna (Annie), Tue, Jan 12 at 9:00 AM, Kim Muster, DDS (KM)");
  expect(filled("[Date] [Unknown] [OfficeName] [OfficePhone]", who, visit, lists())).toBe(
    "[Date] [Unknown] Sample Dental (503)555-0100",
  );
  const atClinic = { ...visit, ClinicNum: 3 };
  expect(filled("[ClinicName] [ClinicPhone] [PracticeName]", who, atClinic, lists())).toBe(
    "Example Branch (503)555-0133 Sample Dental",
  );
  // Who is asked to come earlier is told that time.
  const early = { ...visit, DateTimeAskedToArrive: "2027-01-12T08:45:00-08:00" };
  expect(familyLine(who, early, lists())).toBe("Anna:  Tue, Jan 12 at 8:45 AM");
});

test("what somebody is called is never taken for a field", () => {
  expect(filled("[NameF], [time]", { ...who, FName: "[time]" }, visit, lists())).toBe("[time], 9:00 AM");
});

test("a day as the practice writes it to patients", () => {
  const day = "2027-01-02";
  expect(
    ["", "d", "D", "MM/dd/yyyy", "dddd, MMMM d", "d 'of' MMM yy", "M-d"].map((format) => dayIn(day, format)),
  ).toEqual([
    "01/02/2027",
    "01/02/2027",
    "Saturday, January 2, 2027",
    "01/02/2027",
    "Saturday, January 2",
    "2 of Jan 27",
    "1-2",
  ]);
});

test("the address below an email to many, where the practice has it so", () => {
  expect(withPostalAddress("Hello", null, lists())).toBe("Hello");
  const on = lists({ EmailDisclaimerIsOn: "1", EmailDisclaimerTemplate: "Sent by [PostalAddress]" });
  expect(withPostalAddress("Hello", 3, on)).toBe(
    "Hello\r\n\r\n\r\nSent by Sample Dental\r\n1 Invented St\r\nNowhere, OR 00000",
  );
  expect(filled("[NameF] [EmailDisclaimer]", who, visit, on)).toContain("Anna Sent by Sample Dental");
});

test("from which address an email goes out", () => {
  const address = (EmailAddressNum: number, UserNum: number | null, SenderAddress = "") => ({
    EmailAddressNum,
    UserNum,
    SenderAddress,
    EmailUsername: `a${EmailAddressNum}@example.com`,
  });
  const of = (more: Record<string, string>) =>
    ({
      ...lists({ EmailDefaultAddressNum: "1", ...more }),
      EmailAddresses: [address(1, null), address(2, null, "branch@example.com"), address(4, 7), address(5, 8)],
    }) as unknown as FromLists;
  expect(addressChoices(7, of({ EasyNoClinics: "0" }))).toEqual([
    { value: 0, text: "Practice/Clinic" },
    { value: 4, text: "a4@example.com" },
  ]);
  expect(fromFor(0, 3, of({ EasyNoClinics: "0" }))).toEqual({
    EmailAddressNum: 2,
    FromAddress: "Example Branch <branch@example.com>",
  });
  expect(fromFor(0, null, of({}))).toEqual({ EmailAddressNum: 1 });
  expect(fromFor(4, 3, of({}))).toEqual({ EmailAddressNum: 4 });
});
