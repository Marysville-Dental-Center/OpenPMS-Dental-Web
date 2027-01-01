// SPDX-License-Identifier: AGPL-3.0-or-later
// Screenings without a page: the words, what a new one begins with, whose turn is next, and what a save sends.
import type { Schemas } from "../../api/types";
import type { Day } from "../../ui/dates";

export type Group = Schemas["ScreenGroup"];
export type Whole = Schemas["ScreenGroupEditWindow"];
export type Person = Whole["Patients"][number];
export type Screening = Whole["Screens"][number];
type Permission = Schemas["PatScreenPerm"];

export const placeWords: Readonly<Record<Schemas["PlaceOfService"], string>> = {
  Office: "Office",
  PatientsHome: "Patient's home",
  InpatHospital: "Inpatient hospital",
  OutpatHospital: "Outpatient hospital",
  SkilledNursFac: "Skilled nursing facility",
  CustodialCareFacility: "Custodial care facility",
  OtherLocation: "Other location",
  MobileUnit: "Mobile unit",
  School: "School",
  MilitaryTreatFac: "Military treatment facility",
  FederalHealthCenter: "Federal health center",
  PublicHealthClinic: "Public health clinic",
  RuralHealthClinic: "Rural health clinic",
  EmergencyRoomHospital: "Emergency room, hospital",
  AmbulatorySurgicalCenter: "Ambulatory surgical center",
  TelehealthOutsideHome: "Telehealth, outside of the home",
  TelehealthInHome: "Telehealth, at home",
  OutreachSiteOrStreet: "Outreach site or street",
};
export const permissionWords: Readonly<Record<Permission, string>> = {
  Unknown: "Unknown",
  Allowed: "Allowed",
  NoPermission: "No permission",
  Refused: "Refused",
  Absent: "Absent",
  Behavior: "Behavior",
  Other: "Other",
};
export const raceWords: Readonly<Record<Schemas["PatientRaceOld"], string>> = {
  Unknown: "Unknown",
  Multiracial: "Multiracial",
  HispanicLatino: "Hispanic, Latino",
  AfricanAmerican: "African American",
  White: "White",
  HawaiiOrPacIsland: "Hawaiian or Pacific Islander",
  AmericanIndian: "American Indian",
  Asian: "Asian",
  Other: "Other",
  Aboriginal: "Aboriginal",
  BlackHispanic: "Black Hispanic",
};
export const gradeWords: Readonly<Record<Schemas["PatientGrade"], string>> = {
  Unknown: "Unknown",
  First: "1st",
  Second: "2nd",
  Third: "3rd",
  Fourth: "4th",
  Fifth: "5th",
  Sixth: "6th",
  Seventh: "7th",
  Eighth: "8th",
  Ninth: "9th",
  Tenth: "10th",
  Eleventh: "11th",
  Twelfth: "12th",
  PrenatalWIC: "Prenatal, WIC",
  PreK: "Pre-K",
  Kindergarten: "Kindergarten",
  Other: "Other",
};
export const urgencyWords: Readonly<Record<Schemas["TreatmentUrgency"], string>> = {
  Unknown: "Unknown",
  NoProblems: "No problems",
  NeedsCare: "Needs care",
  Urgent: "Urgent",
};
export const sexWords: Readonly<Record<Schemas["PatientGender"], string>> = {
  Unknown: "Unknown",
  Male: "Male",
  Female: "Female",
  Other: "Other",
};
export const findings = [
  ["HasCaries", "Has Caries", "Caries"],
  ["EarlyChildCaries", "Early Childhood Caries", "Early"],
  ["CariesExperience", "Caries Experience", "Experience"],
  ["ExistingSealants", "Existing Sealants", "Sealants"],
  ["NeedsSealants", "Needs Sealants", "Needs them"],
  ["MissingAllTeeth", "Missing All Teeth", "No teeth"],
] as const;

export const choicesOf = <Value extends string>(words: Readonly<Record<Value, string>>) =>
  (Object.entries(words) as [Value, string][]).map(([value, text]) => ({ value, text }));

/** Full years. Null without a birth date, and for one that is still to come. */
export function ageAt(birth: Day | null, today: Day): number | null {
  if (!birth || birth > today) return null;
  const years = Number(today.slice(0, 4)) - Number(birth.slice(0, 4));
  return today.slice(5) < birth.slice(5) ? years - 1 : years;
}

export const orderAfter = (all: readonly Screening[]): number =>
  Math.max(0, ...all.map(({ ScreenGroupOrder }) => ScreenGroupOrder ?? 0)) + 1;

/** From this one on, round to the beginning: the first who may be screened and wasn't yet. */
export function nextPerson<One extends Pick<Person, "ScreenPatNum" | "PatScreenPerm">>(
  people: readonly One[],
  isScreened: (one: One) => boolean,
  from = 0,
): One | null {
  const inTurn = [...people.slice(from), ...people.slice(0, from)];
  return inTurn.find((one) => one.PatScreenPerm === "Allowed" && !isScreened(one)) ?? null;
}

/** The page that fills a sheet, for this group. It goes back to the group by itself. */
const inGroup = ({ ScreenGroupNum, ProvNum }: Group, person: Person | null) => ({
  ...(person && { PatNum: person.PatNum, ScreenPatNum: person.ScreenPatNum }),
  ScreenGroupNum,
  ...(ProvNum && { ProvNum }),
});
const queryOf = (given: object): string =>
  new URLSearchParams(Object.entries(given).map(([key, one]) => [key, String(one)])).toString();
/**
 * With the group's own layout. Without one somebody on the list gets the built-in one, and somebody without a name the practice's first one
 * where it has any, as in the Windows app.
 */
export function newSheetAddress(
  group: Group,
  person: Person | null,
  layouts: readonly { SheetDefNum: number; Description: string }[],
): string {
  const own = layouts.find(({ SheetDefNum }) => SheetDefNum === group.SheetDefNum);
  const [first] = layouts.toSorted(
    (one, other) => one.Description.localeCompare(other.Description, "en-US") || one.SheetDefNum - other.SheetDefNum,
  );
  const SheetDefNum = (own ?? (person ? undefined : first))?.SheetDefNum;
  return `/forms/0?${queryOf({ ...inGroup(group, person), ...(SheetDefNum ? { SheetDefNum } : { BuiltIn: "Screening" }) })}`;
}
export const storedSheetAddress = (group: Group, SheetNum: number, person: Person | null): string =>
  `/forms/${SheetNum}?${queryOf(inGroup(group, person))}`;

/** What the form of one screening holds. An age that isn't typed is worked out from the birth date. */
export interface Draft {
  ScreenGroupOrder: string;
  Gender: Schemas["PatientGender"];
  RaceOld: Schemas["PatientRaceOld"];
  GradeLevel: Schemas["PatientGrade"];
  Age: string;
  Birthdate: Day | null;
  Urgency: Schemas["TreatmentUrgency"];
  HasCaries: Schemas["YN"];
  EarlyChildCaries: Schemas["YN"];
  CariesExperience: Schemas["YN"];
  ExistingSealants: Schemas["YN"];
  NeedsSealants: Schemas["YN"];
  MissingAllTeeth: Schemas["YN"];
  Comments: string;
}
export const draftOf = (one: Schemas["Screen"]): Draft => ({
  ScreenGroupOrder: String(one.ScreenGroupOrder ?? 1),
  Gender: one.Gender ?? "Unknown",
  RaceOld: one.RaceOld ?? "Unknown",
  GradeLevel: one.GradeLevel ?? "Unknown",
  Age: one.Age ? String(one.Age) : "",
  Birthdate: one.Birthdate?.slice(0, 10) ?? null,
  Urgency: one.Urgency ?? "Unknown",
  HasCaries: one.HasCaries ?? "Unknown",
  EarlyChildCaries: one.EarlyChildCaries ?? "Unknown",
  CariesExperience: one.CariesExperience ?? "Unknown",
  ExistingSealants: one.ExistingSealants ?? "Unknown",
  NeedsSealants: one.NeedsSealants ?? "Unknown",
  MissingAllTeeth: one.MissingAllTeeth ?? "Unknown",
  Comments: one.Comments ?? "",
});
const isWhole = (text: string, most: number) => /^\d+$/.test(text.trim()) && Number(text) <= most;
export const faultsOf = ({ ScreenGroupOrder, Age, Birthdate, Comments }: Draft, today: Day) => ({
  ScreenGroupOrder: isWhole(ScreenGroupOrder, 1_000_000) ? null : "A number",
  Age: Age.trim() === "" || isWhole(Age, 255) ? null : "A number of years",
  Birthdate: Birthdate && Birthdate > today ? "This day is still to come" : null,
  Comments: Comments.length > 255 ? `${Comments.length - 255} letters too long` : null,
});
/** Only the members that are given. */
export function bodyOf(given: Partial<Draft>, whole: Draft, today: Day) {
  const { ScreenGroupOrder, Age, ...rest } = given;
  const isAgeSent = Age !== undefined || (rest.Birthdate !== undefined && whole.Age.trim() === "");
  return {
    ...rest,
    ...(ScreenGroupOrder !== undefined && { ScreenGroupOrder: Number(ScreenGroupOrder) }),
    ...(isAgeSent && { Age: whole.Age.trim() ? Number(whole.Age) : (ageAt(whole.Birthdate, today) ?? 0) }),
  };
}
