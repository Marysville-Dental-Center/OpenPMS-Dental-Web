// SPDX-License-Identifier: AGPL-3.0-or-later
// Required Fields: what the practice wants filled in, always or under conditions, and what of it is missing. One can save all the same.
import type { Schemas } from "../../../api/types";
import type { ListRows } from "../../../app/lists";
import { type Day, parts, readDate } from "../../../ui/dates";
import { age } from "../words";
import { readDayTime } from "./dates";
import { type Draft, type Field, isBirthdateHidden } from "./draft";
import { type EditLists, hasProgram, isOn, regionOf, same } from "./lists";
import { shortEthnicities } from "./typing";

type Row = ListRows["RequiredFields"];
type Condition = ListRows["RequiredFieldConditions"];
export type RequiredName = Row["FieldName"];

export interface Required {
  /** Referred From is no field of the draft: it is changed at once, in a window of its own. */
  field: Field | "ReferredFrom";
  /** What is wrong with it; nothing when it is filled in. */
  missing?: string;
}

/** What the checks need beside what is typed. */
export interface About {
  today: Day;
  /** Of a birth date that the answer leaves out. */
  age: number | null;
  isBirthdateHidden: boolean;
  /** Somebody or something referred the patient. */
  isReferred: boolean;
  /** Codes that are an ethnicity and no race. */
  ethnicities: ReadonlySet<string>;
}

/** `before`: the window as it opened, with a birth date that was shown on request. */
export function aboutOf(
  answer: Schemas["PatientEditWindow"],
  before: Draft,
  today: Day,
  raceCodes: readonly Schemas["Cdcrec"][] = [],
): About {
  const { Patient: patient, MemberFacts, RaceNames, RefAttaches } = answer;
  // The names come with a code of the CDC's tree: E is the branch of the ethnicities.
  const named = [...RaceNames, ...raceCodes].flatMap(({ CdcrecCode, HeirarchicalCode }) =>
    CdcrecCode && HeirarchicalCode?.startsWith("E") ? [CdcrecCode] : [],
  );
  return {
    today,
    age: MemberFacts.find((one) => one.PatNum === patient.PatNum)?.AgeYears ?? null,
    isBirthdateHidden: isBirthdateHidden(answer) && !before.Birthdate,
    isReferred: RefAttaches.some((one) => one.RefType === "RefFrom"),
    ethnicities: new Set([...shortEthnicities.map((one) => one.code), ...named]),
  };
}

const blank = "Text box cannot be blank.";
const none = "Selection cannot be 'None'.";
const unknown = "Selection cannot be 'Unknown'.";

const isEthnicity = (code: string, { ethnicities }: About): boolean => ethnicities.has(code);

type IsMissing = (draft: Draft, about: About) => boolean;
type Rule = readonly [field: Required["field"], text: string, isMissing?: IsMissing];

/** The field of each name, what is said when it is missing, and when that is so if not simply when it is empty. */
const rules: Partial<Record<RequiredName, Rule>> = {
  Address: ["Address", blank],
  Address2: ["Address2", blank],
  AddressPhoneNotes: ["AddrNote", blank],
  AdmitDate: ["AdmitDate", "Hospital admit date must be selected."],
  AskArriveEarly: ["AskToArriveEarly", blank],
  BillingType: ["BillingType", "A billing type must be selected."],
  Birthdate: [
    "Birthdate",
    "Birthdate must be selected.",
    (draft, about) => !draft.Birthdate && !about.isBirthdateHidden,
  ],
  ChartNumber: ["ChartNumber", blank],
  City: ["City", blank],
  Clinic: ["ClinicNum", "Selection cannot be 'Unassigned'."],
  CollegeName: ["SchoolName", blank],
  County: ["County", blank],
  CreditType: ["CreditType", blank],
  DateFirstVisit: ["DateFirstVisit", "Date First Visit must be selected."],
  DateTimeDeceased: ["DateTimeDeceased", "Date-Time deceased must be entered."],
  DischargeDate: ["DischargeDate", "Hospital discharge date must be selected."],
  EligibilityExceptCode: ["CanadianEligibilityCode", "Selection cannot be '0 - Please Choose'."],
  EmailAddress: ["Email", blank],
  EmergencyName: ["ICEName", blank],
  EmergencyPhone: ["ICEPhone", blank],
  Employer: ["EmployerName", blank],
  Ethnicity: ["Races", none, (draft, about) => !draft.Races.some((one) => isEthnicity(one, about))],
  FeeSchedule: ["FeeSched", none],
  FirstName: ["FName", blank],
  Gender: ["Gender", "Gender cannot be 'Unknown'.", (draft) => draft.Gender === "Unknown"],
  GenderIdentity: ["GenderIdentity", "A gender identity must be selected."],
  GradeLevel: ["GradeLevel", unknown, (draft) => draft.GradeLevel === "Unknown"],
  HomePhone: ["HmPhone", blank],
  Language: ["Language", none],
  LastName: ["LName", blank],
  MedicaidID: ["MedicaidID", blank],
  MedicaidState: ["MedicaidState", blank],
  MiddleInitial: ["MiddleI", blank],
  MothersMaidenFirstName: ["MotherMaidenFname", blank],
  MothersMaidenLastName: ["MotherMaidenLname", blank],
  PreferConfirmMethod: ["PreferConfirmMethod", none, (draft) => draft.PreferConfirmMethod === "None"],
  PreferContactMethod: ["PreferContactMethod", none, (draft) => draft.PreferContactMethod === "None"],
  PreferRecallMethod: ["PreferRecallMethod", none, (draft) => draft.PreferRecallMethod === "None"],
  PreferredName: ["Preferred", blank],
  PrimaryProvider: ["PriProv", "Selection cannot be 'Select Provider'."],
  Race: ["Races", "Race is required", (draft, about) => draft.Races.every((one) => isEthnicity(one, about))],
  ReferredFrom: ["ReferredFrom", blank, (_, about) => !about.isReferred],
  ResponsibleParty: ["ResponsParty", blank],
  Salutation: ["Salutation", blank],
  SecondaryProvider: ["SecProv", none],
  SexualOrientation: ["SexualOrientation", "A sexual orientation must be selected."],
  Site: ["Site", blank],
  SocialSecurityNumber: ["SSN", blank],
  State: ["State", blank],
  StudentStatus: ["StudentStatus", "A student status must be selected."],
  TextOK: ["TxtMsgOk", "Either Y or N must be selected.", (draft) => draft.TxtMsgOk === "Unknown"],
  Title: ["Title", blank],
  TreatmentUrgency: ["Urgency", unknown, (draft) => draft.Urgency === "Unknown"],
  TrophyFolder: ["TrophyFolder", blank],
  Ward: ["Ward", blank],
  WirelessPhone: ["WirelessPhone", blank],
  WorkPhone: ["WkPhone", blank],
  Zip: ["Zip", blank],
};

const publicHealth: readonly RequiredName[] = [
  "Race",
  "Ethnicity",
  "County",
  "Site",
  "GradeLevel",
  "TreatmentUrgency",
  "ResponsibleParty",
  "SexualOrientation",
  "GenderIdentity",
];

/** Of what the practice doesn't show, nothing is required. */
function hiddenNames(lists: EditLists): ReadonlySet<RequiredName> {
  const groups: readonly (readonly [boolean, readonly RequiredName[]])[] = [
    [!isOn(lists, "ShowFeatureEhr"), ["MothersMaidenFirstName", "MothersMaidenLastName", "DateTimeDeceased"]],
    [!hasProgram(lists, "TrophyEnhanced"), ["TrophyFolder"]],
    [isOn(lists, "EasyHideHospitals"), ["Ward", "AdmitDate", "DischargeDate"]],
    [isOn(lists, "EasyHidePublicHealth"), publicHealth],
    [isOn(lists, "EasyNoClinics"), ["Clinic"]],
    [isOn(lists, "EasyHideMedicaid"), ["MedicaidID", "MedicaidState"]],
    [!isOn(lists, "PriProvDefaultToSelectProv"), ["PrimaryProvider"]],
    [true, [regionOf(lists) === "CA" ? "StudentStatus" : "EligibilityExceptCode"]],
  ];
  return new Set(groups.flatMap(([isHidden, names]) => (isHidden ? names : [])));
}

// ---- Conditions ----

function compare<T extends number | string>(one: T, operator: Condition["Operator"], other: T): boolean {
  switch (operator) {
    case "Equals":
      return one === other;
    case "NotEquals":
      return one !== other;
    case "GreaterThan":
      return one > other;
    case "GreaterThanOrEqual":
      return one >= other;
    case "LessThan":
      return one < other;
    case "LessThanOrEqual":
      return one <= other;
  }
}

/** One condition, or two: both must hold, or either when the second says Or. */
function inRange<T extends number | string>(
  value: T | null,
  of: readonly Condition[],
  read: (text: string) => T,
): boolean {
  if (value === null) return false;
  const met = of.map((one) => compare(value, one.Operator, read(one.ConditionValue)));
  return met.length < 2 || of[1]?.ConditionRelationship === "And" ? !met.includes(false) : met.includes(true);
}

/** Any of them for "is"; none of them for "is not". */
function isAmong(value: string, of: readonly Condition[]): boolean {
  const isThere = of.some((one) => one.ConditionValue === value);
  const operator = of[0]?.Operator;
  return operator === "Equals" ? isThere : operator === "NotEquals" && !isThere;
}

export function ageOn(birthdate: Day, today: Day): number {
  const [from, to] = [parts(birthdate), parts(today)];
  const isBefore = to.month < from.month || (to.month === from.month && to.day < from.day);
  return to.year - from.year - (isBefore ? 1 : 0);
}

/** 7y 3m, and from 18 years on 18: today, or on the day of death. Of a birth date that isn't shown the API says it. */
export function ageText({
  answer,
  now,
  about,
}: {
  answer: Schemas["PatientEditWindow"];
  now: Draft;
  about: About;
}): string {
  const { today, isBirthdateHidden } = about;
  if (isBirthdateHidden) return age(answer.MemberFacts.find((one) => one.PatNum === answer.Patient.PatNum) ?? {});
  const born = readDate(now.Birthdate, today).value;
  const died = readDayTime(now.DateTimeDeceased, today).value?.slice(0, 10) as Day | undefined;
  return born ? ageFrom(born, died ?? today) : "";
}

/** In the words of the page: "29", "8m". Nothing for somebody who isn't born yet or can't be as old. */
export function ageFrom(born: Day, to: Day): string {
  if (born > to) return "";
  const AgeYears = ageOn(born, to);
  const months = (Number(to.slice(5, 7)) - Number(born.slice(5, 7)) + 12) % 12;
  const AgeMonths = (months - (to.slice(8) < born.slice(8) ? 1 : 0) + 12) % 12;
  return AgeYears > 115 ? "" : age({ AgeYears, AgeMonths });
}

const studentWords: Partial<Record<string, string>> = { N: "Nonstudent", P: "Parttime", F: "Fulltime" };

/** All conditions of one kind together. */
export function isKindMet(
  kind: RequiredName,
  of: readonly Condition[],
  draft: Draft,
  about: About,
  lists: EditLists,
): boolean {
  const dayTime = (text: string) => readDayTime(text, about.today).value;
  const dated = (text: string) => inRange(dayTime(text), of, (one) => dayTime(one) ?? "");
  const medicaid = (value: string) =>
    isOn(lists, "EasyHideMedicaid") || of.some((one) => (one.Operator === "Equals") === (value === ""));
  switch (kind) {
    case "AdmitDate":
      return isOn(lists, "EasyHideHospitals") || dated(draft.AdmitDate);
    case "DischargeDate":
      return isOn(lists, "EasyHideHospitals") || dated(draft.DischargeDate);
    case "DateTimeDeceased":
      return !isOn(lists, "ShowFeatureEhr") || dated(draft.DateTimeDeceased);
    case "Birthdate": {
      // It is the age that is compared.
      const birthdate = readDate(draft.Birthdate, about.today).value;
      const age = about.isBirthdateHidden ? about.age : birthdate === null ? null : ageOn(birthdate, about.today);
      return inRange(age, of, Number);
    }
    case "BillingType":
      return isAmong(String(draft.BillingType), of);
    case "Clinic":
      return isOn(lists, "EasyNoClinics") || isAmong(String(draft.ClinicNum), of);
    case "PrimaryProvider":
      return isAmong(String(draft.PriProv), of);
    case "Gender":
      return isAmong(draft.Gender, of);
    case "Language":
      return isAmong(draft.Language || "None", of);
    case "PatientStatus":
      return isAmong(draft.PatStatus, of);
    case "Position":
      return isAmong(draft.Position, of);
    case "MedicaidID":
      return medicaid(draft.MedicaidID);
    case "MedicaidState":
      return medicaid(draft.MedicaidState);
    case "StudentStatus":
      return regionOf(lists) === "CA" || isAmong(studentWords[draft.StudentStatus] ?? "", of);
    default:
      return false;
  }
}

/** Always without conditions; else every kind of condition has to hold. */
export function isWanted(
  { RequiredFieldNum }: Row,
  { RequiredFieldConditions }: EditLists,
  isMet: (kind: RequiredName, of: readonly Condition[]) => boolean,
): boolean {
  const all = RequiredFieldConditions.filter((one) => one.RequiredFieldNum === RequiredFieldNum);
  const kinds = new Set(all.map((one) => one.ConditionType));
  return [...kinds].every((kind) =>
    isMet(
      kind,
      all.filter((one) => one.ConditionType === kind),
    ),
  );
}

/** A state that isn't in the practice's list, or a Medicaid ID of another length than that state has. */
function faults(name: RequiredName, draft: Draft, { StateAbbrs }: EditLists): readonly Required[] {
  const find = (text: string) => StateAbbrs.find((one) => same(one.Abbr, text));
  const wrong = (field: "State" | "MedicaidState"): readonly Required[] =>
    draft[field] && !find(draft[field]) ? [{ field, missing: "Invalid state abbreviation" }] : [];
  if (name === "State") return wrong("State");
  if (name !== "MedicaidState") return [];
  const length = find(draft.MedicaidState)?.MedicaidIDLength ?? 0;
  const missing = `Medicaid ID length must be ${length} digits for the state of ${draft.MedicaidState}.`;
  const isLengthWrong = length > 0 && length !== draft.MedicaidID.length;
  return [...wrong("MedicaidState"), ...(isLengthWrong ? [{ field: "MedicaidID", missing } as const] : [])];
}

/** What the practice has in its list, without what it doesn't show. */
export function requiredRows(lists: EditLists): readonly Row[] {
  const hidden = hiddenNames(lists);
  return lists.RequiredFields.filter((row) => row.FieldType === "PatientInfo" && !hidden.has(row.FieldName));
}

/** One field: whether it has an asterisk now, and what is wrong with it. */
export function check(
  { FieldName }: Row,
  isWantedNow: boolean,
  draft: Draft,
  about: About,
  lists: EditLists,
): readonly Required[] {
  const rule = rules[FieldName];
  if (!rule) return [];
  // Looked at whenever the practice has the field in its list, also while its conditions don't hold.
  const others = faults(FieldName, draft, lists);
  if (!isWantedNow) return others;
  const [field, missing, isMissing = (now: Draft) => field !== "ReferredFrom" && !now[field]] = rule;
  return [isMissing(draft, about) ? { field, missing } : { field }, ...others];
}

/** Every field of Edit patient with an asterisk now, and what is missing of them. */
export const requiredFields = (draft: Draft, about: About, lists: EditLists): readonly Required[] =>
  requiredRows(lists).flatMap((row) => {
    const isWantedNow = isWanted(row, lists, (kind, of) => isKindMet(kind, of, draft, about, lists));
    return check(row, isWantedNow, draft, about, lists);
  });
