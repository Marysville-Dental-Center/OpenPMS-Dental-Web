// SPDX-License-Identifier: AGPL-3.0-or-later
// Everything Edit patient shows, as it is typed. It is made from the one answer, and what differs from it at the end is the save.
import type { Schemas } from "../../../api/types";
import { shortDate } from "../../../ui/dates";
import { ssn } from "../words";
import type { EditLists } from "./lists";

type Window = Schemas["PatientEditWindow"];
type Patient = Schemas["Patient"];

/** Fields of the patient that are stored as they are typed. */
export const textFields = [
  "LName",
  "FName",
  "MiddleI",
  "Preferred",
  "Title",
  "Salutation",
  "Address",
  "Address2",
  "City",
  "State",
  "Zip",
  "Country",
  "HmPhone",
  "WkPhone",
  "WirelessPhone",
  "Email",
  "CreditType",
  "ChartNumber",
  "MedicaidID",
  "SchoolName",
  "AddrNote",
  "County",
  "TrophyFolder",
  "Ward",
  "Language",
  "StudentStatus",
] as const satisfies readonly (keyof Patient)[];
type TextField = (typeof textFields)[number];

/** Keys of other records. None is 0 in a list and null in the save. */
export const keyFields = [
  "PriProv",
  "SecProv",
  "FeeSched",
  "BillingType",
  "ClinicNum",
  "ResponsParty",
] as const satisfies readonly (keyof Patient)[];
type KeyField = (typeof keyFields)[number];

const choices = {
  PatStatus: "Patient",
  Gender: "Male",
  Position: "Single",
  GradeLevel: "Unknown",
  Urgency: "Unknown",
  PreferContactMethod: "None",
  PreferConfirmMethod: "None",
  PreferRecallMethod: "None",
  TxtMsgOk: "Unknown",
  CanadianEligibilityCode: 0,
  HasSuperBilling: false,
  HasSignedTil: false,
} as const satisfies Partial<Patient>;
type ChoiceField = keyof typeof choices;
export const choiceFields = Object.keys(choices) as readonly ChoiceField[];

export type Draft = Record<TextField, string> &
  Record<KeyField, number> & { [Field in ChoiceField]: NonNullable<Patient[Field]> } & {
    // Typed as text, and read by the checks.
    Birthdate: string;
    SSN: string;
    DateFirstVisit: string;
    AdmitDate: string;
    DischargeDate: string;
    DateTimeDeceased: string;
    AskToArriveEarly: string;
    /** The name of the site. */
    Site: string;
    EmployerName: string;
    ICEName: string;
    ICEPhone: string;
    Pronoun: Schemas["PronounPreferred"];
    /** The patient lets the prescribing service share their medication history. */
    SharesHistory: boolean;
    MotherMaidenFname: string;
    MotherMaidenLname: string;
    MedicaidState: string;
    SexualOrientation: string;
    SexualOrientationNote: string;
    GenderIdentity: string;
    GenderIdentityNote: string;
    Races: readonly string[];
    Guardians: readonly Schemas["PatientEditGuardian"][];
    IsApptScheduleRestricted: boolean;
    SpecialtyDefNum: number;
    /** Out of all automated texts, and of all automated e-mail. */
    IsOutOfTexts: boolean;
    IsOutOfEmail: boolean;
    Same: Schemas["PatientEditBoxes"];
  };
export type Field = keyof Draft;

const day = (value: string | null | undefined): string =>
  value && value >= "1880" ? shortDate(value.slice(0, 10)) : "";

/** 3/9/2027 2:05 PM */
export function showDayTime(value: string | null | undefined): string {
  if (!value || value < "1880") return "";
  const [hour = 0, minute = 0] = value.slice(11, 16).split(":").map(Number);
  return `${day(value)} ${hour % 12 || 12}:${String(minute).padStart(2, "0")} ${hour < 12 ? "AM" : "PM"}`;
}

export function draftOf(answer: Window, lists: EditLists, { isNew = false } = {}): Draft {
  const { Patient: patient, Note, EhrPatient, CommOptOuts } = answer;
  const from = <Name extends string, Value>(names: readonly Name[], value: (name: Name) => Value) =>
    Object.fromEntries(names.map((name) => [name, value(name)])) as Record<Name, Value>;
  return {
    ...from(textFields, (name) => patient[name] ?? ""),
    ...from(keyFields, (name) => patient[name] ?? 0),
    ...({ ...choices, ...from(choiceFields, (name) => patient[name] ?? choices[name]) } as Pick<Draft, ChoiceField>),
    // Until it is saved for the first time it is stored as deleted.
    ...(isNew && { PatStatus: "Patient" }),
    StudentStatus: patient.StudentStatus || "N",
    Birthdate: day(patient.Birthdate),
    SSN: ssn(patient.SSN ?? ""),
    DateFirstVisit: day(patient.DateFirstVisit),
    AdmitDate: day(patient.AdmitDate),
    DischargeDate: day(EhrPatient.DischargeDate),
    DateTimeDeceased: showDayTime(patient.DateTimeDeceased),
    AskToArriveEarly: patient.AskToArriveEarly ? String(patient.AskToArriveEarly) : "",
    Site: lists.Sites.find((one) => one.SiteNum === patient.SiteNum)?.Description ?? "",
    EmployerName: answer.EmployerName,
    ICEName: Note.ICEName ?? "",
    ICEPhone: Note.ICEPhone ?? "",
    Pronoun: Note.Pronoun ?? "None",
    SharesHistory: (Note.Consent ?? []).includes("ShareMedicationHistoryErx"),
    MotherMaidenFname: EhrPatient.MotherMaidenFname ?? "",
    MotherMaidenLname: EhrPatient.MotherMaidenLname ?? "",
    MedicaidState: EhrPatient.MedicaidState ?? "",
    SexualOrientation: EhrPatient.SexualOrientation ?? "",
    SexualOrientationNote: EhrPatient.SexualOrientationNote ?? "",
    GenderIdentity: EhrPatient.GenderIdentity ?? "",
    GenderIdentityNote: EhrPatient.GenderIdentityNote ?? "",
    Races: answer.Races,
    Guardians: answer.Guardians,
    IsApptScheduleRestricted: answer.IsApptScheduleRestricted,
    SpecialtyDefNum: answer.SpecialtyDefNum ?? 0,
    IsOutOfTexts: (CommOptOuts.Text ?? []).includes("All"),
    IsOutOfEmail: (CommOptOuts.Email ?? []).includes("All"),
    Same: answer.SameForFamily,
  };
}

/** Nobody yet: what a new line of Add family is made from. */
export const blankDraft = (lists: EditLists): Draft =>
  draftOf(
    {
      Patient: {},
      EmployerName: "",
      Note: {},
      EhrPatient: {},
      Races: [],
      Guardians: [],
      CommOptOuts: {},
      IsApptScheduleRestricted: false,
      SpecialtyDefNum: null,
      SameForFamily: {},
    } satisfies Partial<Window> as unknown as Window,
    lists,
  );

/** There is one, and the answer left it out: it has an age, and no birth date. */
export const isBirthdateHidden = ({ Patient: patient, MemberFacts }: Window): boolean =>
  !patient.Birthdate && typeof MemberFacts.find((one) => one.PatNum === patient.PatNum)?.AgeYears === "number";

/** What was shown on request is from then on what the window opened with: only another value is a change. */
export const keepShown = (before: Draft, now: Draft, shown: Partial<Pick<Draft, "SSN" | "Birthdate">>) => ({
  before: { ...before, ...shown },
  now: { ...now, ...shown },
});

/** The most signs that are stored. The state is two letters in America, the API takes more. */
export const longest: Partial<Record<Field, number>> = {
  LName: 100,
  FName: 100,
  MiddleI: 100,
  Preferred: 100,
  Title: 15,
  Salutation: 100,
  SSN: 100,
  Address: 100,
  Address2: 100,
  City: 100,
  State: 100,
  Zip: 100,
  Country: 255,
  HmPhone: 30,
  WkPhone: 30,
  WirelessPhone: 30,
  Email: 100,
  CreditType: 1,
  ChartNumber: 100,
  MedicaidID: 20,
  MedicaidState: 50,
  SchoolName: 255,
  County: 255,
  TrophyFolder: 255,
  Ward: 255,
  ICEName: 255,
  ICEPhone: 30,
  MotherMaidenFname: 255,
  MotherMaidenLname: 255,
  SexualOrientationNote: 255,
  GenderIdentityNote: 255,
};

/** The sentence for a text that can't be stored whole. `name`: the label of the field. */
export function tooLong(field: Field, name: string, value: unknown): string | undefined {
  const most = longest[field];
  if (most === undefined || typeof value !== "string" || value.length <= most) return undefined;
  const [can, has] = [most, value.length].map((count) => count.toLocaleString("en-US"));
  return `"${name}" is too long to save: it can have ${can} characters and has ${has}. Please shorten it.`;
}
