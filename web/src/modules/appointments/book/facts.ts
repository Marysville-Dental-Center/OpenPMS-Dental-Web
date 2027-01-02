// SPDX-License-Identifier: AGPL-3.0-or-later
// What stands on an appointment, in the words of the Windows app (AppointmentPeriodTables.cs, ControlApptPanel.DrawElement).
import { alertsNotShown, type MaySeeAlerts, othersNotShown } from "../../../app/alertsShown";
import { countWords, waitingIn } from "../../../app/healthWaiting";
import { noKnownAllergies, saysNoAllergies } from "../../../app/noAllergies";
import { nameOf } from "../../../app/patient";
import { shortDate, timeText } from "../../../ui/dates";
import { dollars } from "../../../ui/money";
import { type Appointment, type BookLists, hasTime, isNote, minutesOf, type Patient } from "./answers";
import type { Fact } from "./view";

export interface About {
  appointment: Appointment;
  /** Gone for an appointment whose patient was deleted. */
  patient: Patient | undefined;
  lists: BookLists;
  isLate: boolean;
}

const line = "\n";
const labeled = (label: string, text: string): string => text && `${label}${text}`;
const relations: Record<string, string> = {
  Brother: "br",
  CareGiver: "cg",
  Child: "c",
  Father: "d",
  FosterChild: "fc",
  Friend: "f",
  Grandchild: "gc",
  Grandfather: "gf",
  Grandmother: "gm",
  Grandparent: "gp",
  Guardian: "g",
  LifePartner: "lp",
  Mother: "m",
  Other: "o",
  Parent: "p",
  Self: "se",
  Sibling: "sb",
  Sister: "ss",
  Sitter: "s",
  Spouse: "sp",
  Stepchild: "sc",
  Stepfather: "sf",
  Stepmother: "sm",
};

/** Sample, 'Annie' Anna B */
export const nameIn = (patient: Patient | undefined): string => (patient ? nameOf(patient) : "");

function address({ Address, Address2, City, State, Zip }: Patient): string {
  const second = Address2 && `${Address2.startsWith("#") ? " " : line}${Address2}`;
  return `${Address}${second}${line}${City}, ${State} ${Zip}`;
}

export function ageOf({ AgeYears, AgeMonths }: Patient): string {
  if (AgeYears === null) return "Age: ?";
  return AgeYears < 18 ? `${AgeYears}y ${AgeMonths ?? 0}m` : `Age: ${AgeYears}`;
}

export function labOf({ LabCases }: Appointment): string {
  return LabCases.map((one) => {
    const laboratory = LabCases.length > 1 && one.LaboratoryNum !== null ? `${one.Laboratory}: ` : "";
    if (one.DateTimeChecked) return `${laboratory}Lab Quality Checked`;
    if (one.DateTimeRecd) return `${laboratory}Lab Received`;
    const due = labeled(", Due: ", shortDate(one.DateTimeDue?.slice(0, 10)));
    return `${laboratory}${one.DateTimeSent ? "Lab Sent" : "Lab Not Sent"}${due}`;
  }).join(line);
}

/** The carriers of an appointment, each with the color the practice has given it. */
export function insuranceOf({ appointment, patient, lists }: About): readonly { text: string; color: number }[] {
  if (isNote(appointment)) return [];
  const rows = [appointment.CarrierNum1, appointment.CarrierNum2].flatMap((number, at) => {
    const carrier = number !== null && lists.Carriers.find((one) => one.CarrierNum === number);
    return carrier ? [{ text: `Ins${at + 1}: ${carrier.CarrierName}`, color: carrier.ApptTextBackColor }] : [];
  });
  return rows.length === 0 && patient?.HasInsurance ? [{ text: "Insured", color: 0 }] : rows;
}

/** "DR (HYG)": who does it, and who else. */
export function providersOf({ IsHygiene, ProvNum, ProvHyg }: Appointment, { Providers }: BookLists): string {
  const abbr = (number: number | null) => Providers.find((one) => one.ProvNum === number)?.Abbr ?? "";
  const [first, second] = IsHygiene ? [ProvHyg, ProvNum] : [ProvNum, ProvHyg];
  return `${abbr(first)}${second ? ` (${abbr(second)})` : ""}`;
}

/** The procedures with the color of each. The program keeps them as `<span color="-65536">Ex</span>`. */
export function coloredProcedures({ ProcsColored }: Appointment): readonly { text: string; color: number | null }[] {
  const plain = ProcsColored.replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&quot;", '"')
    .replaceAll("&amp;", "&");
  const parts = plain.split("</span>").filter(Boolean);
  return parts.map((part, index) => {
    const [, color, text = part] = /^<span color="(-?\d*)">(.*)$/s.exec(part) ?? [];
    return { text: text && index < parts.length - 1 ? `${text},` : text, color: color ? Number(color) : null };
  });
}

type Say = (about: About & { patient: Patient }) => string;

/** What a patient note has too: the program shows all else only on real appointments. */
const always: Record<string, Say> = {
  ASAP_A: ({ appointment }) => (appointment.Priority === "ASAP" ? "A" : ""),
  ChartNumAndName: ({ appointment, patient }) => `${newPatient(appointment)}${appointment.PatNum} ${nameIn(patient)}`,
  ChartNumber: ({ appointment }) => String(appointment.PatNum),
  CreditType: ({ patient }) => patient.CreditType,
  DiscountPlan: ({ patient }) => (patient.DiscountPlanNum === null ? "" : `DiscountPlan: ${patient.DiscountPlan}`),
  HasDiscount_D: ({ patient }) => (patient.DiscountPlanNum === null ? "" : "D"),
  HasFamilyBalance: ({ patient }) => (patient.HasFamilyBalance ? "$" : ""),
  HasIns_I: ({ patient }) => (patient.HasInsurance ? "I" : ""),
  InsToSend_excl: ({ patient }) => (patient.HasUnsentInsurance ? "!" : ""),
  IsLate_L: ({ appointment, isLate }) =>
    isLate && ["Scheduled", "Complete"].includes(appointment.AptStatus) ? "L" : "",
  Note: ({ appointment }) => appointment.Note,
  PatientName: ({ appointment, patient }) => `${newPatient(appointment)}${nameIn(patient)}`,
  PatientNameF: ({ appointment, patient }) => `${newPatient(appointment)}${patient.FName}`,
  PatientNamePref: ({ patient }) => patient.Preferred,
  PatientWard: ({ patient }) => `Patient Ward: ${patient.Ward}`,
  PatNum: ({ appointment }) => `PatNum: ${appointment.PatNum}`,
  PatNumAndName: ({ appointment, patient }) => `${newPatient(appointment)}${appointment.PatNum} ${nameIn(patient)}`,
  ProphyPerioPastDue_P: ({ appointment }) => (appointment.IsProphyOrPerioPastDue ? "P" : ""),
  RecallPastDue_R: ({ appointment }) => (appointment.IsRecallPastDue ? "R" : ""),
  VerifyIns_V: ({ appointment }) => (appointment.IsInsuranceToVerify ? "V" : ""),
};

const onlyReal: Record<string, Say> = {
  Address: ({ patient }) => address(patient),
  AddrNote: ({ patient }) => labeled("AddrNote: ", patient.AddrNote),
  Age: ({ patient }) => ageOf(patient),
  ASAP: ({ appointment }) => (appointment.Priority === "ASAP" ? "ASAP" : ""),
  AssistantAbbr: ({ appointment, lists }) =>
    lists.Employees.find((one) => one.EmployeeNum === appointment.Assistant)?.FName.slice(0, 2) ?? "",
  Birthdate: ({ patient }) => shortDate(patient.Birthdate),
  EstPatientPortion: ({ appointment }) => dollars(appointment.PatientPortion),
  Guardians: ({ patient }) =>
    patient.Guardians.map(({ FName, Preferred, Relationship }) => {
      const relation = relations[Relationship];
      return `${Preferred.trim() ? Preferred : FName}${relation ? `(${relation})` : ""}`;
    }).join(),
  HmPhone: ({ patient }) => `Hm: ${patient.HmPhone}`,
  Insurance: (about) =>
    insuranceOf(about)
      .map(({ text }) => text)
      .join(line),
  Lab: ({ appointment }) => labOf(appointment),
  MedOrPremed_plus: ({ patient }) => (patient.HasMedicalAlert ? "+" : ""),
  MedUrgNote: ({ patient }) => patient.MedUrgNote,
  NetProduction: ({ appointment }) => dollars(appointment.NetProduction),
  PreAuthFlag: ({ appointment }) => appointment.mark?.preAuth ?? "",
  PremedFlag: ({ patient }) => (patient.Premed ? "Premedicate" : ""),
  Procs: ({ appointment }) => appointment.ProcDescript,
  Production: ({ appointment }) => dollars(appointment.Production),
  Provider: ({ appointment, lists }) => providersOf(appointment, lists),
  TimeAskedToArrive: ({ appointment: { DateTimeAskedToArrive } }) =>
    hasTime(DateTimeAskedToArrive) ? timeText(minutesOf(DateTimeAskedToArrive)) : "",
  WirelessPhone: ({ patient }) => `Cell: ${patient.WirelessPhone}`,
  WkPhone: ({ patient }) => `Wk: ${patient.WkPhone}`,
};

const newPatient = ({ IsNewPatient }: Appointment): string => (IsNewPatient ? "NP-" : "");

/** What a fact says about this appointment; nothing when there is nothing to say, and then it takes no room. */
export function textOf({ name, field }: Fact, about: About): string {
  const { appointment, patient } = about;
  if (!patient) return "";
  if (field) {
    const fields = field.of === "Appointment" ? appointment.ApptFields : patient.PatFields;
    return fields.findLast((one) => one.FieldName === field.name)?.FieldValue ?? "";
  }
  const say = always[name] ?? (isNote(appointment) ? undefined : onlyReal[name]);
  return say?.({ ...about, patient }) ?? "";
}

interface Alerts {
  /** `!` for premedication, an urgent note or an allergy; `+` where only a problem is on file, or nobody has said which of the two. */
  mark: "!" | "+" | null;
  words: readonly string[];
  /** In plain letters beside them: the problems of somebody with an alert, and that there are no known allergies. */
  plain: readonly string[];
}

/**
 * What the day's answer knows of a patient's alerts, whatever the view shows. Premedication and the urgent note it has in words, and they stand there
 * for everybody who sees the book. The names of allergies and problems come for who may read them (`patient.alerts`); without them there is only that
 * something is on file (`HasMedicalAlert`). `maySee`: whether this person may read the names (`useMaySeeAlerts`); others are told that there can be
 * more than they see. An empty list says nothing here: nobody may have asked yet.
 */
export function alertOf(patient: Patient | undefined, maySee: MaySeeAlerts): Alerts | null {
  if (!patient) return null;
  const urgent = [patient.Premed ? "Premedicate" : "", patient.MedUrgNote.trim()].filter((one) => one !== "");
  const named = maySee ? patient.alerts : undefined;
  if (!named) {
    if (urgent.length > 0)
      return { mark: "!", words: [...urgent, ...(maySee === false ? [othersNotShown] : [])], plain: [] };
    if (!patient.HasMedicalAlert) return null;
    const words = maySee
      ? ["Allergy or problem on file"]
      : ["Medical alert", ...(maySee === false ? [alertsNotShown] : [])];
    return { mark: "+", words, plain: [] };
  }
  const listed = named.Allergies.filter((one) => !saysNoAllergies(one.Description, one.Reaction));
  const allergies = listed.map(({ Description, Reaction, IsUnknown }) => {
    const name = IsUnknown ? "an allergy whose name is gone" : Description;
    return Reaction.trim() ? `${name} (${Reaction.trim()})` : name;
  });
  const problems = named.Problems.map(({ DiseaseName, IsUnknown }) =>
    IsUnknown ? "a problem whose name is gone" : DiseaseName,
  );
  const waiting = waitingIn(named);
  const onForms = countWords(waiting);
  const words = [
    ...urgent,
    ...(allergies.length > 0 ? [`Allergies: ${allergies.join(", ")}`] : []),
    ...(waiting?.Allergies ? [onForms] : []),
  ];
  const others = [
    ...(problems.length > 0 ? [`Problems: ${problems.join(", ")}`] : []),
    ...(onForms && !waiting?.Allergies ? [onForms] : []),
  ];
  const isNone =
    allergies.length === 0 && !waiting?.Allergies && (named.AllergiesState === "None" || named.Allergies.length > 0);
  const none = isNone ? [noKnownAllergies] : [];
  if (words.length > 0) return { mark: "!", words, plain: [...others, ...none] };
  if (others.length > 0) return { mark: "+", words: others, plain: none };
  return isNone ? { mark: null, words: [], plain: none } : null;
}

/** All of it in words, the alerts first. */
export const wordsOf = (alerts: Alerts | null): readonly string[] => (alerts ? [...alerts.words, ...alerts.plain] : []);
