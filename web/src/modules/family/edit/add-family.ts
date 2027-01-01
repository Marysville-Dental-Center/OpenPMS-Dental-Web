// SPDX-License-Identifier: AGPL-3.0-or-later
// Add family: up to five at once, the first of them the guarantor. What the first line copies to the others, the checks before the save, and
// what is sent. Their insurance is added after them, each of the two in a save of its own.
import type { Operations, Schemas } from "../../../api/types";
import { type ListRows, prefOf } from "../../../app/lists";
import { mayHaveGone } from "../../../app/open";
import type { NewPatient } from "../../../app/patient-search";
import { troubleOf } from "../../../app/problems";
import type { Saved } from "../../../app/saving";
import { type Day, readDate, shortDate } from "../../../ui/dates";
import { blankDraft, type Draft, type Field, tooLong } from "./draft";
import { type EditLists, isOn, same } from "./lists";
import { refusalOf } from "./refusals";
import { type About, check, isKindMet, isWanted, type Required, type RequiredName, requiredRows } from "./required";
import { storedSsn } from "./save";
import { missingQuestion } from "./steps";

type Body = Operations["addFamily"]["Body"];

export const lineCount = 5;

export type Line = Pick<
  Draft,
  | "LName"
  | "FName"
  | "Birthdate"
  | "Position"
  | "PriProv"
  | "SecProv"
  | "SSN"
  | "Email"
  | "WirelessPhone"
  | "TxtMsgOk"
  | "PatStatus"
  | "BillingType"
  | "ClinicNum"
> & {
  /** Nothing is chosen at first. */
  Gender: Draft["Gender"] | "";
  /** Covered by the first and by the second insurance. */
  isCovered: readonly [boolean, boolean];
};

export interface Insurance {
  /** The line of the subscriber, from 1; 0 for none. */
  subscriber: number;
  SubscriberID: string;
  CarrierName: string;
  CarrierPhone: string;
  EmployerName: string;
  GroupName: string;
  GroupNum: string;
  /** What was picked from a list. It counts only as long as the fields still say the same. */
  carrier?: { CarrierNum: number; CarrierName: string; Phone: string } | undefined;
  plan?:
    | { PlanNum: number; CarrierName: string; EmployerName: string; GroupName: string; GroupNum: string }
    | undefined;
}

export type SharedFields = Pick<Draft, "HmPhone" | "Address" | "Address2" | "City" | "State" | "Zip" | "AddrNote">;

export interface FamilyDraft {
  shared: SharedFields;
  lines: readonly Line[];
  insurances: readonly [Insurance, Insurance];
  referral?: { ReferralNum: number } | undefined;
  /** A communication that was entered in this window; the guarantor gets it. */
  CommlogNum?: number | undefined;
}

// ---- What it starts with, and what is copied ----

const noInsurance: Insurance = {
  subscriber: 0,
  SubscriberID: "",
  CarrierName: "",
  CarrierPhone: "",
  EmployerName: "",
  GroupName: "",
  GroupNum: "",
};

/** The usual billing type of a clinic, if it isn't hidden. */
function usualBillingType(ClinicNum: number, { ClinicPrefs, Prefs, Defs }: EditLists): number {
  const own = ClinicPrefs.find((one) => one.ClinicNum === ClinicNum && one.PrefName === "PracticeDefaultBillType");
  const DefNum = Number(own?.ValueString || prefOf(Prefs, "PracticeDefaultBillType"));
  return Defs.some((one) => one.DefNum === DefNum && !one.IsHidden) ? DefNum : 0;
}

/** The clinic's provider, else the practice's, else the first one; none where the practice wants one to be chosen. */
function usualProvider(ClinicNum: number, lists: EditLists): number {
  if (isOn(lists, "PriProvDefaultToSelectProv")) return 0;
  const clinic = isOn(lists, "EasyNoClinics")
    ? undefined
    : lists.Clinics.find((one) => one.ClinicNum === ClinicNum && ClinicNum !== 0);
  const ProvNum = clinic ? clinic.DefaultProv : Number(prefOf(lists.Prefs, "PracticeDefaultProv"));
  const all = lists.Providers.filter((one) => !one.IsHidden);
  return (all.find((one) => one.ProvNum === ProvNum) ?? all[0])?.ProvNum ?? 0;
}

/** `ClinicNum`: the clinic one works in. `first`: what was typed in Select Patient, for the guarantor. */
export function newFamily(ClinicNum: number, lists: EditLists, first: NewPatient = {}): FamilyDraft {
  const line = (index: number): Line => ({
    LName: "",
    FName: "",
    Birthdate: "",
    Gender: "",
    Position: index < 2 ? "Married" : "Child",
    PriProv: usualProvider(ClinicNum, lists),
    SecProv: 0,
    SSN: "",
    Email: "",
    WirelessPhone: "",
    TxtMsgOk: "Unknown",
    PatStatus: "Patient",
    BillingType: usualBillingType(ClinicNum, lists),
    ClinicNum,
    isCovered: [false, false],
  });
  const { LName = "", FName = "", Birthdate = "" } = first;
  const guarantor = { ...line(0), LName, FName, Birthdate: Birthdate && shortDate(Birthdate) };
  return {
    shared: { HmPhone: "", Address: "", Address2: "", City: "", State: "", Zip: "", AddrNote: "" },
    lines: Array.from({ length: lineCount }, (_, index) => (index === 0 ? guarantor : line(index))),
    insurances: [noInsurance, noInsurance],
  };
}

/** The last name of the first line, for a line that has none or still had the same. */
function lastName(line: Line, before: Line, oldFirst: string, first: string): string {
  if (line.LName === "") return line.FName ? first : "";
  if (line.LName !== oldFirst) return line.LName;
  return line.FName === "" && before.FName !== "" ? "" : first;
}

/** The telephone number too. The e-mail address never: no two patients have the same. */
function wirelessPhone(line: Line, oldFirst: string, first: string): string {
  if (!line.FName) return "";
  return line.WirelessPhone === "" || line.WirelessPhone === oldFirst ? first : line.WirelessPhone;
}

/** One line changed by hand, and what follows from it in the others. */
export function changeLine(family: FamilyDraft, index: number, given: Partial<Line>, lists: EditLists): FamilyDraft {
  const before = family.lines;
  // Another clinic brings its usual billing type.
  const usual = given.ClinicNum === undefined ? 0 : usualBillingType(given.ClinicNum, lists);
  const changes = usual ? { ...given, BillingType: usual } : given;
  const changed = before.map((line, at) => (at === index ? { ...line, ...changes } : line));
  const [oldFirst, first] = [before[0], changed[0]];
  if (!oldFirst || !first) return family;
  const areNames = "FName" in changes || (index === 0 && ("LName" in changes || "WirelessPhone" in changes));
  const forAll: Partial<Line> = {};
  if (index === 0) {
    for (const field of ["PriProv", "SecProv", "BillingType", "ClinicNum"] as const)
      if (field in changes) forAll[field] = first[field];
  }
  const lines = changed.map((line, at): Line => {
    if (at === 0) return { ...line, ...forAll };
    return {
      ...line,
      ...forAll,
      ...(areNames && {
        LName: lastName(line, before[at] ?? line, oldFirst.LName, first.LName),
        WirelessPhone: wirelessPhone(line, oldFirst.WirelessPhone, first.WirelessPhone),
      }),
      // The box of the first line ticks it for everybody who is there, and takes it from everybody.
      ...(index === 0 &&
        changes.isCovered && {
          isCovered: [0, 1].map((which) =>
            changes.isCovered?.[which] === oldFirst.isCovered[which]
              ? line.isCovered[which]
              : Boolean(line.FName) && changes.isCovered?.[which],
          ) as [boolean, boolean],
        }),
    };
  });
  return { ...family, lines };
}

type Carrier = ListRows["Carriers"];

/** Carriers of the same name are told apart by what follows it. */
export const inFull = (one: Carrier): string =>
  [one.CarrierName, one.Phone, one.Address, one.Address2, one.City, one.State, one.Zip].filter(Boolean).join(", ");

/** The carriers that begin with what is typed, by name. Nothing once one of them is picked and still stands there. */
export function similarCarriers(
  all: readonly Carrier[],
  { CarrierName, CarrierPhone, carrier }: Insurance,
  most = 20,
): readonly Carrier[] {
  const begin = CarrierName.trim().toLowerCase();
  if (!begin || (carrier?.CarrierName === CarrierName && carrier.Phone === CarrierPhone)) return [];
  return all.filter((one) => !one.IsHidden && one.CarrierName.toLowerCase().startsWith(begin)).slice(0, most);
}

// ---- The checks ----

const isNamed = ({ LName, FName }: Line): boolean => LName !== "" && FName !== "";
const isTouched = ({ LName, FName }: Line): boolean => LName.trim() !== "" || FName.trim() !== "";
export const isFilledIn = ({ subscriber, SubscriberID, CarrierName }: Insurance): boolean =>
  subscriber > 0 && SubscriberID !== "" && CarrierName !== "";

/** Statuses for which an address may be another patient's too. */
const withoutEmailRule: readonly Draft["PatStatus"][] = ["NonPatient", "Archived", "Deleted"];

function sameEmail(lines: readonly Line[]): string | undefined {
  const emails = lines.map((line) =>
    line.FName && !withoutEmailRule.includes(line.PatStatus) ? line.Email.trimEnd() : "",
  );
  for (const [at, email] of emails.entries()) {
    const other = email ? emails.findIndex((one, index) => index > at && same(one, email)) : -1;
    if (other >= 0)
      return `Patients ${at + 1} and ${other + 1} have the same e-mail address. Each patient must have a different e-mail address, or none.`;
  }
  return undefined;
}

function insuranceFault({ lines, insurances }: FamilyDraft): string | undefined {
  const hasNamelessSubscriber = insurances.some(({ subscriber }) => {
    const line = lines[subscriber - 1];
    return subscriber > 1 && line && !isNamed(line);
  });
  if (hasNamelessSubscriber) return "Subscriber must have name entered.";
  const isCovering = (which: number) => lines.some((line) => line.isCovered[which]);
  const isHalf = insurances.some(
    (one, which) =>
      !isFilledIn(one) && (one.subscriber > 0 || one.SubscriberID || one.CarrierName || isCovering(which)),
  );
  if (isHalf) return "Subscriber, Subscriber ID, and Carrier are all required fields if adding insurance.";
  for (const which of [0, 1] as const) {
    if (!isFilledIn(insurances[which])) continue;
    const name = `Insurance information${which === 0 ? "" : " 2"}`;
    if (!isCovering(which)) return `${name} has been filled in, but has not been assigned to any patients.`;
    if (lines.some((line) => line.isCovered[which] && !isNamed(line)))
      return `Insurance information ${which + 1} has been filled in, but has been assigned to a patient with no name.`;
  }
  return undefined;
}

const labels: Partial<Record<Field, string>> = {
  LName: "Last Name",
  FName: "First Name",
  SSN: "SS#",
  Email: "E-mail",
  WirelessPhone: "Wireless Phone",
  HmPhone: "Home Phone",
  Address: "Address",
  Address2: "Address2",
  City: "City",
  State: "ST",
  Zip: "Zip",
};

function tooLongIn(one: SharedFields | Line): string | undefined {
  for (const [field, value] of Object.entries(one) as [Field, unknown][]) {
    const text = tooLong(field, labels[field] ?? field, value);
    if (text) return text;
  }
  return undefined;
}

/** What has to be right before the save, in the order of the Windows app. */
export function familyFault(family: FamilyDraft, today: Day, lists: EditLists): string | undefined {
  const { lines } = family;
  const [first] = lines;
  for (const one of [...lines, family.shared]) {
    const text = tooLongIn(one);
    if (text) return text;
  }
  if (lines.some((line) => readDate(line.Birthdate, today).fault !== null))
    return "Please fix data entry errors first.";
  const email = sameEmail(lines);
  if (email) return email;
  if (!first || !isNamed(first)) return "Guarantor name must be entered.";
  const nameless = lines.findIndex((line) => !isNamed(line) && (line.FName || line.Birthdate || line.SSN));
  if (nameless > 0)
    return `Patient ${nameless + 1} would not be added, because the first or the last name is missing. Enter it, or clear what was typed for this patient.`;
  const insurance = insuranceFault(family);
  if (insurance) return insurance;
  const named = lines.filter(isNamed);
  const isClinicNeeded = !isOn(lists, "EasyNoClinics") && !isOn(lists, "ClinicAllowPatientsAtHeadquarters");
  if (isClinicNeeded && named.some((line) => !line.ClinicNum))
    return "Current settings for clinics do not allow patients to be added to the 'Unassigned' clinic. Please select a clinic.";
  if (isOn(lists, "PriProvDefaultToSelectProv") && named.some((line) => !line.PriProv))
    return "Primary provider must be set.";
  return undefined;
}

const sharedNames = new Set<RequiredName>([
  "Address",
  "Address2",
  "AddressPhoneNotes",
  "City",
  "HomePhone",
  "ReferredFrom",
  "State",
  "Zip",
]);
const lineNames = new Set<RequiredName>([
  "BillingType",
  "Birthdate",
  "Clinic",
  "EmailAddress",
  "FirstName",
  "Gender",
  "LastName",
  "PrimaryProvider",
  "SecondaryProvider",
  "SocialSecurityNumber",
  "TextOK",
  "WirelessPhone",
]);
/** The employer is the plan's here. */
const insuranceNames: Partial<Record<RequiredName, keyof Insurance>> = {
  Carrier: "CarrierName",
  Employer: "EmployerName",
  GroupName: "GroupName",
  GroupNum: "GroupNum",
  InsurancePhone: "CarrierPhone",
  InsuranceSubscriber: "subscriber",
  InsuranceSubscriberID: "SubscriberID",
};

export type FamilyRequired =
  | (Required & { where: "shared" })
  | (Required & { where: "line"; line: number })
  | { where: "insurance"; field: keyof Insurance; missing?: string };

/** This window says it a little differently from Edit Patient. */
const ownWords = ({ field, missing }: Required, line: number): Required => {
  if (!missing) return { field };
  if (field === "BillingType" && line === 0)
    return { field, missing: "A billing type must be selected for the guarantor." };
  if (field === "SecProv") return { field, missing: "Selection cannot be 'none'" };
  if (field === "PriProv") return { field, missing: "Selection cannot be 'Select Provider'" };
  return { field, missing };
};

/** The required fields of this window. A condition holds for all when it holds for one of the five. */
export function requiredOfFamily(
  { shared, lines, insurances, referral }: FamilyDraft,
  today: Day,
  lists: EditLists,
): readonly FamilyRequired[] {
  const blank = blankDraft(lists);
  const drafts = lines.map((line): Draft => ({ ...blank, ...shared, ...line, Gender: line.Gender || "Unknown" }));
  const [first = blank] = drafts;
  const about: About = {
    today,
    age: null,
    isBirthdateHidden: false,
    isReferred: referral !== undefined,
    ethnicities: new Set(),
  };
  const isMet: Parameters<typeof isWanted>[2] = (kind, of) => {
    // A condition on a field that isn't in this window holds.
    if (!["Birthdate", "Clinic", "Gender", "PrimaryProvider"].includes(kind)) return true;
    const counted = drafts.filter((_, at) => kind !== "Gender" || lines[at]?.Gender);
    return counted.some((draft) => isKindMet(kind, of, draft, about, lists));
  };
  return requiredRows(lists).flatMap((row): readonly FamilyRequired[] => {
    const isWantedNow = isWanted(row, lists, isMet);
    const field = insuranceNames[row.FieldName];
    if (field) {
      const missing = field === "subscriber" ? "Selection cannot be 'none'" : "Text box cannot be blank.";
      if (!isWantedNow) return [];
      return [{ where: "insurance", field, ...(!insurances[0][field] && { missing }) }];
    }
    if (sharedNames.has(row.FieldName))
      return check(row, isWantedNow, first, about, lists).map((one) => ({ ...one, where: "shared" }));
    if (!lineNames.has(row.FieldName)) return [];
    return drafts.flatMap((draft, line) =>
      line === 0 || isTouched(draft as unknown as Line)
        ? check(row, isWantedNow, draft, about, lists).map((one) => ({
            ...ownWords(one, line),
            where: "line" as const,
            line,
          }))
        : [],
    );
  });
}

// ---- What is sent ----

export function familyBody(
  { shared, lines, referral, CommlogNum }: FamilyDraft,
  today: Day,
  said: { isMissingOk?: boolean; isDuplicateOk?: boolean } = {},
): Body {
  return {
    Shared: { ...shared, State: shared.State.trim(), Zip: shared.Zip.trim() },
    // What isn't chosen is left out: the API then takes its usual value.
    Members: lines.filter(isNamed).map(({ isCovered: _, ...line }) => {
      const member = {
        ...line,
        Gender: line.Gender || "Unknown",
        Birthdate: readDate(line.Birthdate, today).value,
        SSN: storedSsn(line.SSN),
      };
      return Object.fromEntries(Object.entries(member).filter(([, value]) => value !== null && value !== 0));
    }),
    ...(referral && { ReferralNum: referral.ReferralNum }),
    ...(CommlogNum && { CommlogNum }),
    ...(said.isMissingOk && { SavedWithRequiredFieldsMissing: true }),
    ...(said.isDuplicateOk && { DuplicateOk: true }),
  };
}

/** Each of the two adults is the subscriber, or the spouse of the other one; everybody else is a child. */
function relation(line: number, subscriber: number): Schemas["Relat"] {
  if (line > 2) return "Child";
  return subscriber === 3 - line ? "Spouse" : "Self";
}

/** One's own insurance comes before the spouse's; otherwise in the order of the window. */
function ordinal(line: number, which: 0 | 1, { lines, insurances }: FamilyDraft): number {
  const covered = lines[line - 1]?.isCovered ?? [false, false];
  const isBoth = covered[0] && covered[1];
  if (!isBoth) return 1;
  const isSecondFirst = line <= 2 && insurances[0].subscriber !== line && insurances[1].subscriber === line;
  return (which === 0) === isSecondFirst ? 2 : 1;
}

/** The plan that was picked, as long as nobody typed something else over it; otherwise the API finds or makes one. */
function planOf(one: Insurance): Pick<Operations["coverPatients"]["Body"], "PlanNum" | "NewPlan"> {
  const { CarrierName, CarrierPhone, EmployerName, GroupName, GroupNum, carrier, plan } = one;
  const isPlan = (["CarrierName", "EmployerName", "GroupName", "GroupNum"] as const).every(
    (field) => plan?.[field] === one[field],
  );
  if (plan && isPlan) return { PlanNum: plan.PlanNum };
  const isCarrier = carrier?.CarrierName === CarrierName && carrier.Phone === CarrierPhone;
  return {
    NewPlan: {
      ...(carrier && isCarrier ? { CarrierNum: carrier.CarrierNum } : { CarrierName, CarrierPhone }),
      EmployerName,
      GroupName,
      GroupNum,
    },
  };
}

/** One of the practice's plans: its words go into the fields; who is covered and by which ID stays. */
export function withPlan(
  family: FamilyDraft,
  which: 0 | 1,
  { PlanNum, CarrierNum, CarrierName, Phone, EmpName, GroupName, GroupNum }: Schemas["InsPlanShown"],
): FamilyDraft {
  const words = { CarrierName, EmployerName: EmpName ?? "", GroupName, GroupNum };
  const next: Insurance = {
    ...family.insurances[which],
    ...words,
    CarrierPhone: Phone,
    plan: { PlanNum, ...words },
    ...(CarrierNum && { carrier: { CarrierNum, CarrierName, Phone } }),
  };
  return { ...family, insurances: which === 0 ? [next, family.insurances[1]] : [family.insurances[0], next] };
}

/** The insurances that were filled in, by the name of their carrier. */
export const carriersOf = ({ insurances }: FamilyDraft): readonly string[] =>
  insurances.filter(isFilledIn).map((one) => one.CarrierName);

/**
 * After the family is there: one body for each insurance. The answer has the members by age; they were added in the order of the lines, so
 * their numbers have it. Nothing when it has another count of members: then nobody knows who is who.
 */
export function coverBodies(
  family: FamilyDraft,
  added: readonly Schemas["Patient"][],
): readonly { carrier: string; body: Operations["coverPatients"]["Body"] }[] | undefined {
  const sent = family.lines.flatMap((line, at) => (isNamed(line) ? [at + 1] : []));
  const numbers = added.map((one) => one.PatNum ?? 0).sort((one, other) => one - other);
  if (numbers.length !== sent.length) return undefined;
  const patNumOf = (line: number) => numbers[sent.indexOf(line)] ?? 0;
  return ([0, 1] as const).flatMap((which) => {
    const one = family.insurances[which];
    if (!isFilledIn(one)) return [];
    const Patients = sent
      .filter((line) => family.lines[line - 1]?.isCovered[which])
      .map((line) => ({
        PatNum: patNumOf(line),
        Relationship: relation(line, one.subscriber),
        Ordinal: ordinal(line, which, family),
      }));
    const body = {
      Source: "AddFamily" as const,
      ...planOf(one),
      Subscriber: patNumOf(one.subscriber),
      SubscriberID: one.SubscriberID,
      Patients,
    };
    return [{ carrier: one.CarrierName, body }];
  });
}

/** The family is there whatever becomes of its insurance. */
const coverFailed = (carrier: string, reason: string): string =>
  `The family was added, but not this insurance. Add it in the Family module: ${carrier}\n${reason}`;
const coverUnknown = (carrier: string): string =>
  `The family was added. Whether this insurance was added too isn't known, as the answer was lost. Look at it in the Family module before you add it: ${carrier}`;

// ---- From the click on Save ----

export interface FamilyTools {
  ask: (question: { title?: string; text: string; yes: string; no: string }) => Promise<boolean>;
  add: (body: Body) => Promise<Saved<"addFamily">>;
  cover: (body: Operations["coverPatients"]["Body"]) => Promise<Saved<"coverPatients">>;
}

export type FamilyOutcome =
  | { kind: "stays"; fault?: { title?: string; text: string } }
  /** `notes`: which insurance has still to be added. */
  | { kind: "saved"; guarantor: number; notes: readonly string[] };

export async function runFamilySave(
  family: FamilyDraft,
  today: Day,
  lists: EditLists,
  tools: FamilyTools,
): Promise<FamilyOutcome> {
  const text = familyFault(family, today, lists);
  if (text) return { kind: "stays", fault: { text } };
  const isMissing = requiredOfFamily(family, today, lists).some((one) => one.missing);
  if (isMissing && !(await tools.ask({ text: missingQuestion, yes: "OK", no: "Cancel" }))) return { kind: "stays" };

  let added = await tools.add(familyBody(family, today, { isMissingOk: isMissing }));
  if (!added.ok) {
    const refusal = refusalOf(added.error);
    if (refusal.kind === "say") return { kind: "stays", fault: refusal };
    if (!(await tools.ask(refusal))) return { kind: "stays" };
    added = await tools.add(familyBody(family, today, { isMissingOk: isMissing, ...refusal.said }));
  }
  if (!added.ok) {
    const { title, text } = troubleOf(added.error);
    return { kind: "stays", fault: { title, text } };
  }

  const bodies = coverBodies(family, added.data.Members);
  const notes = bodies
    ? []
    : carriersOf(family).map((carrier) => coverFailed(carrier, "Look at the members of the family first."));
  for (const { carrier, body } of bodies ?? []) {
    const covered = await tools.cover(body);
    if (covered.ok) continue;
    notes.push(
      mayHaveGone(covered.error) ? coverUnknown(carrier) : coverFailed(carrier, troubleOf(covered.error).text),
    );
  }
  return { kind: "saved", guarantor: added.data.Guarantor, notes };
}
