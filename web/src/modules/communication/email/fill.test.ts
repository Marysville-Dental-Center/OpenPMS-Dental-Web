// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { dateIn, type Filling, type FillLists, filler, hasFields, hiddenIn } from "./fill";

const pref = (PrefName: string, ValueString: string) => ({ PrefName, ValueString });
const lists = {
  Prefs: [
    pref("PracticeTitle", "Example Dental Practice"),
    pref("PracticePhone", "5035550100"),
    pref("PracticeFax", ""),
    pref("PracticeAddress", "1 Example Street"),
    pref("PracticeAddress2", "#4"),
    pref("PracticeCity", "Sampletown"),
    pref("PracticeST", "OR"),
    pref("PracticeZip", "97000"),
    pref("PatientCommunicationDateFormat", "dddd, MMMM d"),
    pref("PatientPortalURL", "https://portal.example.com"),
    pref("EasyNoClinics", "1"),
  ],
  Clinics: [],
  Providers: [{ ProvNum: 2, FName: "Dana", LName: "Sample", Suffix: "DMD", Abbr: "SAMP" }],
  Employees: [{ EmployeeNum: 4, FName: "Fran", LName: "Dummy" }],
  Userods: [{ UserNum: 7, ProvNum: 0, EmployeeNum: 4 }],
} as unknown as FillLists;
const zone = (at: number | string) => ({
  day: String(at).slice(0, 10),
  minutes: Number(String(at).slice(11, 13)) * 60,
});
const filling: Filling = {
  patient: {
    PatNum: 912,
    FName: "Ines",
    LName: "Demo",
    Preferred: "Nes",
    MiddleI: "B",
    Gender: "Female",
    Email: "ines@example.com",
    Birthdate: "1979-03-14",
    SSN: "000-00-0000",
    PriProv: 2,
  },
  facts: {
    NextAppointment: {
      AptNum: 1,
      AptDateTime: "2027-01-14T09:00",
      DateTimeAskedToArrive: null,
      ProvNum: 2,
      Procedures: [{ ProcNum: 1, ProcDate: "2027-01-14", ProcCode: "EX002", Descript: "Sample crown" }],
    },
    RecallDateDue: "2027-05-14",
    MonthlyCardsOnFile: "",
    Guarantor: null,
    Family: [
      { PatNum: 911, LName: "Demo", FName: "Jay", MiddleI: "", Preferred: "" },
      { PatNum: 912, LName: "Demo", FName: "Ines", MiddleI: "B", Preferred: "Nes" },
    ],
    ReferredFrom: [],
  },
  lists,
  UserNum: 7,
  today: "2027-01-12",
  zone,
  maySee: { Birthdate: true, SSN: true },
};
const fill = (template: string, more: Partial<Filling> = {}) => filler({ ...filling, ...more })(template);

test("names, the next visit, the office and who writes", () => {
  expect(fill("Hello [NamePreferredOrFirst] ([namefl], [NameLF])")).toBe(
    "Hello Nes (Ines 'Nes' B Demo, Demo, 'Nes' Ines B)",
  );
  expect(fill("[ApptDate] [ApptTime] [ApptDayOfWeek] [ProvName] [ProvAbbr] [ApptTimeAskedArrive]")).toBe(
    "Thursday, January 14 9:00 AM Thursday Dana Sample, DMD SAMP 9:00 AM",
  );
  expect(fill("[ApptProcsList]")).toBe("01/14/2027 EX002 Sample crown");
  expect(fill("[OfficeName]\r\n[OfficePhone]\r\n[OfficeAddress]")).toBe(
    "Example Dental Practice\n(503)555-0100\n1 Example Street #4\nSampletown, OR 97000",
  );
  expect(fill("[UserNameFL], [FamilyList], [DueDate], [CurrentMonth], [URL]")).toBe(
    "Fran Dummy, Jay Demo,Nes B. Demo, 05/14/2027, January, https://portal.example.com",
  );
});

test("without a visit its fields are empty; what is no field stays", () => {
  const facts = { ...filling.facts, NextAppointment: null };
  expect(fill("On [ApptDate] at [time]. [Something] [GuarantorNameF]", { facts })).toBe("On  at . [Something] ");
  expect([hasFields("Hello", "[NameF]"), hasFields("Hello [ there ]")]).toEqual([true, false]);
});

test("a name that is a field's name isn't filled in itself", () => {
  expect(fill("[NameF]", { patient: { ...filling.patient, FName: "[SSN]" } })).toBe("[SSN]");
});

test("what one may not see stays as its name, and the message says why it can't go", () => {
  const maySee = { Birthdate: false, SSN: false };
  const text = fill("[Birthdate] [SSN] [NameF]", { maySee });
  expect(text).toBe("[Birthdate] [SSN] Ines");
  expect(hiddenIn(text, maySee)).toBe(
    "This text names the birth date and the Social Security number, which you may not see. Ask somebody who may, or take it out.",
  );
  expect(hiddenIn(text, filling.maySee)).toBeNull();
  expect(fill("[Birthdate] [Birthdate_yyyyMMdd]")).toBe("03/14/1979 19790314");
});

test("the practice's format of a date", () => {
  const day = "2027-01-04";
  expect(
    ["d", "", "MM/dd/yyyy", "M/d/yy", "ddd, MMM d", "dddd 'the' d", "M", "HH:mm"].map((format) => dateIn(format, day)),
  ).toEqual([
    "01/04/2027",
    "01/04/2027",
    "01/04/2027",
    "1/4/27",
    "Mon, Jan 4",
    "Monday the 4",
    "January 4",
    "01/04/2027",
  ]);
});
