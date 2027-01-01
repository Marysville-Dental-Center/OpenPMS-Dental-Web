// SPDX-License-Identifier: AGPL-3.0-or-later
// Which patient a member of the file is, what changes on that patient, and what is counted at the end.
import type { Operations, Schemas } from "../../../api/types";
import type { Employer, Member, Person } from "./file";

/** The patients whom each member fits, by name and birth date; or the one whom somebody chose. */
export type Matches = ReadonlyMap<string, readonly number[]>;
/** Capitals and blanks at the ends don't count. Null: without all three nobody is meant. */
export function keyOf({ person: { LName, FName, Birthdate } }: Pick<Member, "person">): string | null {
  const [last, first] = [LName.trim().toLowerCase(), FName.trim().toLowerCase()];
  return last && first && Birthdate ? `${last}|${first}|${Birthdate}` : null;
}
export type Who = { is: "one"; PatNum: number } | { is: "nobody" } | { is: "several" };
export function whoIs(member: Member, matches: Matches, chosen: ReadonlyMap<number, number>): Who {
  const own = chosen.get(member.num);
  if (own !== undefined) return { is: "one", PatNum: own };
  const found = matches.get(keyOf(member) ?? "") ?? [];
  const [first] = found;
  if (first === undefined) return { is: "nobody" };
  return found.length === 1 ? { is: "one", PatNum: first } : { is: "several" };
}

export const nameOf = ({ person: { LName, FName, MiddleI } }: Member): string =>
  [LName, [FName, MiddleI].filter(Boolean).join(" ")].filter(Boolean).join(", ");
/** Of the number only its end, which is enough to compare. */
export const ssnText = ({ person: { SSN } }: Member): string => (SSN ? `•••-••-${SSN.slice(-4)}` : "");

// ---- The patient --------------------------------------------------------------------------------------------------------------------

type Patient = Schemas["Patient"];
const isMasked = (text: string): boolean => /[x*X•]{2,}/.test(text);

/** What the file changes on a patient who is there. What it doesn't say stays. Null: nothing. */
export function changesFor(member: Member, patient: Patient): Person | null {
  const { person } = member;
  const next: Person = { LName: person.LName };
  if (person.StudentStatus) next.StudentStatus = person.StudentStatus;
  if (person.DateTimeDeceased) next.DateTimeDeceased = person.DateTimeDeceased;
  // With a number or a middle name the file names the person whole.
  if (person.SSN || person.MiddleI) Object.assign(next, { FName: person.FName, MiddleI: person.MiddleI ?? "" });
  else if (person.FName) next.FName = person.FName;
  const stored = patient.SSN ?? "";
  if (person.SSN && !(isMasked(stored) && stored.slice(-4) === person.SSN.slice(-4))) next.SSN = person.SSN;
  for (const field of ["WirelessPhone", "Email", "HmPhone", "WkPhone"] as const)
    if (person[field] !== undefined) next[field] = person[field];
  for (const field of ["Address", "Address2", "City", "State", "Zip"] as const)
    if (person[field] !== undefined) next[field] = person[field];
  if (member.hasDemographics) {
    // Empty too: without the permission one doesn't see it, and the server says so if it is to change.
    if (person.Birthdate) next.Birthdate = person.Birthdate;
    if (person.Gender) next.Gender = person.Gender;
    if (person.Position) next.Position = person.Position;
  }
  if (person.Language !== undefined) next.Language = person.Language;
  if (person.SchoolName !== undefined) next.SchoolName = person.SchoolName;
  const old = patient as Record<string, unknown>;
  const changed = Object.entries(next).filter(
    ([field, value]) =>
      String(value ?? "") !== String(old[field] ?? "").slice(0, field === "DateTimeDeceased" ? 10 : undefined),
  );
  return changed.length > 0 ? (Object.fromEntries(changed) as Person) : null;
}
export function newPatient({ person }: Member): Operations["createPatient"]["Body"] {
  const given = Object.fromEntries(Object.entries(person).filter(([, value]) => value !== "" && value != null));
  return {
    ...given,
    LName: person.LName,
    FName: person.FName,
    PatStatus: "Patient",
    Gender: person.Gender ?? "Unknown",
    // The page has looked for the patient by name and birth date already.
    DuplicateOk: true,
    Source: "Ins834",
    WhenEmailTaken: "LeaveOut",
  };
}

const digits = (text: string | undefined): string => (text ?? "").replace(/\D/g, "");
export const employerFor = (employer: Employer, all: readonly Schemas["Employer"][]): number | null =>
  all.find(
    (one) =>
      one.EmpName?.toLowerCase() === employer.EmpName.toLowerCase() &&
      digits(one.Phone) === digits(employer.Phone) &&
      (one.Address ?? "") === employer.Address,
  )?.EmployerNum ?? null;

export const coverageBody = (
  member: Member,
  PatNum: number,
  EmployerNum: number | null,
  DropOthers: boolean,
): Operations["importInsPlanMember"]["Body"] => ({
  PatNum,
  CarrierName: member.payer,
  TIN: member.tin,
  SubscriberID: member.subscriberId,
  GroupNum: member.groupNum,
  Relationship: member.relation,
  ReleaseInfo: member.isReleaseInfo,
  MedicarePart: member.medicarePart ?? null,
  ...(EmployerNum !== null && { EmployerNum }),
  Coverages: member.coverages.map(({ from, to, isDropped }) => ({
    DateEffective: from,
    DateTerm: to,
    IsDropped: isDropped,
  })),
  DropOthers,
});

// ---- What came of it ----------------------------------------------------------------------------------------------------------------

export interface Counts {
  created: number;
  updated: number;
  skipped: number;
  carriers: number;
  plans: number;
  planUpdates: number;
  subscriptions: number;
  subscriptionUpdates: number;
  added: number;
  coverageUpdates: number;
  dropped: number;
  employers: number;
  emailsLeftOut: number;
}
export const noCounts: Counts = {
  created: 0,
  updated: 0,
  skipped: 0,
  carriers: 0,
  plans: 0,
  planUpdates: 0,
  subscriptions: 0,
  subscriptionUpdates: 0,
  added: 0,
  coverageUpdates: 0,
  dropped: 0,
  employers: 0,
  emailsLeftOut: 0,
};
const words: readonly (readonly [keyof Counts, string])[] = [
  ["created", "Patients created"],
  ["updated", "Patients updated"],
  ["skipped", "Patients skipped"],
  ["carriers", "Carriers created"],
  ["plans", "Insurance plans created"],
  ["planUpdates", "Insurance plan updates"],
  ["subscriptions", "Insurance subscriptions created"],
  ["subscriptionUpdates", "Insurance subscriptions updated"],
  ["added", "Patients added to insurance"],
  ["dropped", "Patients dropped from insurance"],
  ["coverageUpdates", "Patients' insurance information updated"],
  ["employers", "Employers created"],
  ["emailsLeftOut", "Email addresses left out, as another patient has them"],
];
export const countLines = (counts: Counts): { name: string; value: string }[] =>
  words.filter(([name]) => counts[name] > 0).map(([name, text]) => ({ name: text, value: String(counts[name]) }));

const differs = { GroupNum: "group number", FilingCode: "filing code", EmployerNum: "employer" } as const;
/** Adds what became of one member's coverages, and says where the file differs from the patient's plan. */
export function addCoverages(
  counts: Counts,
  { IsCarrierCreated, Coverages, DroppedPatPlanNums }: Schemas["InsPlanMemberImport"],
): { counts: Counts; contradiction: string | null } {
  const next = { ...counts };
  if (IsCarrierCreated) next.carriers += 1;
  for (const one of Coverages) {
    if (one.Result === "Dropped") next.dropped += 1;
    if (one.Result !== "Written") continue;
    next[one.IsPlanCreated ? "plans" : "planUpdates"] += 1;
    next[one.IsInsSubCreated ? "subscriptions" : "subscriptionUpdates"] += 1;
    next[one.IsPatPlanCreated ? "added" : "coverageUpdates"] += 1;
  }
  next.dropped += DroppedPatPlanNums.length;
  const all = Coverages.filter(({ Result }) => Result === "PlanDiffers").flatMap(({ Differs }) => Differs);
  const contradiction = [...new Set(all)].map((one) => differs[one]).join(", ");
  const hasOne = Coverages.some(({ Result }) => Result === "PlanDiffers");
  return { counts: next, contradiction: hasOne ? contradiction || "the plan" : null };
}
