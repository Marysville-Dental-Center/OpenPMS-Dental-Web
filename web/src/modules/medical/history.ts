// SPDX-License-Identifier: AGPL-3.0-or-later
// What the lists of the page show of a patient's medical history, in the words of the old window.
import type { Operations, Schemas } from "../../api/types";
import type { Lists } from "../../app/lists";
import { type Day, shortDate } from "../../ui/dates";

export type History = Operations["getMedicalHistory"]["Answer"];
export type Tobacco = NonNullable<History["Tobacco"]>;

interface Coded {
  CodeSystem: string;
  CodeValue: string;
  Description: string;
}
/**
 * With what a No to Current Meds Documented is recorded. Comes with the server after 1.0.0; this type goes when the specification has it.
 * `null`: the codes for it aren't imported. Nothing: the server is from before it.
 */
export type NotDocumented = Coded & { Reasons: readonly Coded[] };
export const notDocumentedIn = ({ DocumentedToday }: History): NotDocumented | null | undefined =>
  (DocumentedToday as { NotDocumented?: NotDocumented | null }).NotDocumented;
export type Allergy = History["Allergies"][number];
export type Problem = Schemas["Disease"];
export type Medication = Schemas["MedicationPat"];
export type Relative = Schemas["FamilyHealth"];
export type Vitals = Schemas["Vitalsign"];
export type Assessment = Tobacco["Assessments"][number];
export type Intervention = Tobacco["Interventions"][number];
export type Code = Schemas["MedicalHistoryCode"];

export const listNames = ["DiseaseDefs", "Medications", "Prefs", "Providers"] as const;
export type MedicalLists = Lists<(typeof listNames)[number]>;

/** With what a row has to be sent back. */
export const etagOf = (history: History, Resource: History["ETags"][number]["Resource"], Key: number | undefined) =>
  history.ETags.find((one) => one.Resource === Resource && one.Key === Key)?.ETag;

// ---- Names ---------------------------------------------------------------------------------------------------------------------------

export interface Names {
  /** "Brand (generic)"; "" for a number that the list doesn't have. */
  medication: (MedicationNum: number | null | undefined) => string;
  generic: (MedicationNum: number | null | undefined) => MedicalLists["Medications"][number] | undefined;
  problem: (DiseaseDefNum: number | null | undefined) => string;
  provider: (ProvNum: number | null | undefined) => string;
}
export function namesOf({ Medications, DiseaseDefs, Providers }: MedicalLists): Names {
  const medications = new Map(Medications.map((one) => [one.MedicationNum, one]));
  const problems = new Map(DiseaseDefs.map((one) => [one.DiseaseDefNum, one.DiseaseName]));
  const providers = new Map(Providers.map((one) => [one.ProvNum, one.Abbr]));
  const generic: Names["generic"] = (number) => {
    const own = medications.get(number ?? 0);
    return own && (medications.get(own.GenericNum ?? 0) ?? own);
  };
  return {
    generic,
    medication: (number) => {
      const own = medications.get(number ?? 0);
      const other = generic(number);
      if (!own) return "";
      return other && other.MedicationNum !== own.MedicationNum ? `${own.MedName} (${other.MedName})` : own.MedName;
    },
    problem: (number) => problems.get(number ?? 0) ?? "",
    provider: (number) => providers.get(number ?? 0) ?? "",
  };
}

/** What an import makes of something that a patient typed and that fits nothing in the list. The API has the last word on it. */
export const isOther = (name: string | null | undefined): boolean => name?.trim().toLowerCase() === "other";

// ---- The lists -----------------------------------------------------------------------------------------------------------------------

/** One that ends today is still taken today. */
export const isTaken = ({ DateStop }: Medication, today: Day): boolean => !DateStop || DateStop >= today;
/** What is resolved is no secret: it shows with the active ones, and only what is inactive is hidden. */
export const isShownProblem = ({ ProbStatus }: Problem): boolean => ProbStatus !== "Inactive";

export const allergyName = ({ Description }: Allergy): string => Description ?? "MISSING ALLERGY";
export const reactionOf = ({ Reaction, DateAdverseReaction }: Allergy): string =>
  [Reaction, shortDate(DateAdverseReaction)].filter(Boolean).join(", ");

export function medicationName({ MedicationNum, MedDescript }: Medication, names: Names): string {
  return (MedicationNum ? names.medication(MedicationNum) : MedDescript) || "MISSING MEDICATION";
}
/** Where an order came from that nobody entered here. */
export function sourceOf({ ErxGuid = "" }: Medication): string {
  if (/^\d+$/.test(ErxGuid) || ErxGuid.startsWith("DS_PatientReported")) return "DoseSpot";
  return /^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/i.test(ErxGuid) ? "NewCrop" : "";
}

const plain = (number: number | undefined): string => (number ? String(number) : "");
export interface VitalsRow {
  date: string;
  pressure: string;
  pulse: string;
  height: string;
  weight: string;
  bmi: string;
}
/** Pounds and inches, as the old window works it out; one decimal. */
export function bmiOf(height: number, weight: number): string {
  return height > 0 && weight > 0 ? ((weight * 703) / (height * height)).toFixed(1) : "";
}
export function vitalsRow(one: Vitals): VitalsRow {
  const { BpSystolic = 0, BpDiastolic = 0, Height = 0, Weight = 0 } = one;
  return {
    date: shortDate(one.DateTaken),
    pressure: BpSystolic || BpDiastolic ? `${BpSystolic}/${BpDiastolic}` : "",
    pulse: plain(one.Pulse),
    height: plain(Height),
    weight: plain(Weight),
    bmi: bmiOf(Height, Weight),
  };
}
/** What the API found for the day on which they were taken. */
export function weightWords({ WeightCode, BMIPercentile = -1 }: Vitals): string {
  const word = { "238131007": "Overweight", "248342006": "Underweight" }[WeightCode ?? ""];
  return [word, BMIPercentile >= 0 && `BMI Percentile ${BMIPercentile}`].filter(Boolean).join(", ");
}

// ---- Tobacco use ---------------------------------------------------------------------------------------------------------------------

/** For a practice without the table of SNOMED CT codes. */
const usualStatuses: Readonly<Record<string, string>> = {
  "266927001": "Unknown if ever smoked",
  "77176002": "Smoker, current status unknown",
  "266919005": "Never smoked",
  "8517006": "Former smoker",
  "428041000124106": "Current some day smoker",
  "449868002": "Current every day smoker",
  "428061000124105": "Light smoker",
  "428071000124103": "Heavy smoker",
};
export const statusName = (code: string, description: string | null | undefined): string =>
  description || usualStatuses[code] || code;
/** An old save wrote a "2" where nothing was chosen. It is no status. */
export const smokingCode = ({ SmokingSnoMed }: Pick<History["Patient"], "SmokingSnoMed">): string =>
  SmokingSnoMed === "2" ? "" : SmokingSnoMed;
export function smokingStatus({ Patient, Tobacco: tobacco }: History): string {
  const code = smokingCode(Patient);
  if (!code) return "None";
  const name = statusName(code, tobacco?.SmokingStatuses.find((one) => one.SnomedCode === code)?.Description);
  return name === code ? `${code} (unknown code)` : name;
}

export type TobaccoRow = {
  key: string;
  /** As the API writes it; the latest comes first. */
  day: Day;
  date: string;
  kind: string;
  text: string;
  note: string;
} & (
  | { is: "assessment"; row: Assessment }
  | { is: "intervention"; row: Intervention }
  | { is: "medication"; row: Medication }
);

/** Assessments, counseling and medications against it in one list, the latest first. `dayOf`: the practice's day of a moment. */
export function tobaccoRows(history: History, dayOf: (moment: string) => Day): TobaccoRow[] {
  const tobacco = history.Tobacco;
  if (!tobacco) return [];
  const dayIn = (moment: string | null | undefined) => (moment ? dayOf(moment) : "");
  const rows: TobaccoRow[] = tobacco.Assessments.map((row) => ({
    is: "assessment",
    row,
    key: `assessment ${row.EhrMeasureEventNum}`,
    day: dayIn(row.DateTEvent),
    date: shortDate(dayIn(row.DateTEvent)),
    kind: row.EventDescription ?? "Assessment",
    text: statusName(row.CodeValueResult ?? "", row.ResultDescription),
    note: row.MoreInfo ?? "",
  }));
  for (const row of tobacco.Interventions)
    rows.push({
      is: "intervention",
      row,
      key: `intervention ${row.InterventionNum}`,
      day: row.DateEntry ?? "",
      date: shortDate(row.DateEntry),
      kind: row.CodeSystem === "RXNORM" ? "Cessation medication" : "Cessation counseling",
      text: [row.CodeDescription || row.CodeValue, row.IsPatDeclined && "declined"].filter(Boolean).join(", "),
      note: row.Note ?? "",
    });
  for (const { MedicationPatNum, CodeDescription } of tobacco.CessationMedications) {
    const row = history.Medications.find((one) => one.MedicationPatNum === MedicationPatNum);
    if (!row) continue;
    const dates = [row.DateStart, row.DateStop].filter((one) => one).map((one) => shortDate(one));
    rows.push({
      is: "medication",
      row,
      key: `medication ${MedicationPatNum}`,
      day: row.DateStart ?? row.DateStop ?? dayIn(row.DateTStamp),
      date: dates.join(" - ") || shortDate(dayIn(row.DateTStamp)),
      kind: "Cessation medication",
      text: CodeDescription ?? "",
      note: row.PatNote ?? "",
    });
  }
  return rows.toSorted((one, other) => other.day.localeCompare(one.day));
}

// ---- Codes to choose from ------------------------------------------------------------------------------------------------------------

export type StatusFilter = "Frequent" | "All" | "User" | "Non-user";
export type InterventionFilter = "Frequent" | "All" | "Counsel" | "Med";
const byWords = (codes: readonly Code[]): Code[] =>
  [...new Map(codes.map((one) => [one.CodeValue, one])).values()].toSorted((one, other) =>
    one.Description.localeCompare(other.Description),
  );

/** `own`: what somebody took from all SNOMED CT codes, and what the patient had before. They show with every filter. */
export function statusCodes(tobacco: Tobacco, filter: StatusFilter, own: readonly Code[]): Code[] {
  const { UserCodes, NonUserCodes, UsedStatusCodes, Assessments } = tobacco;
  const known = new Set([...UserCodes, ...NonUserCodes, ...UsedStatusCodes].map((one) => one.CodeValue));
  const before = Assessments.flatMap(({ CodeValueResult: CodeValue = "", ResultDescription: Description }) =>
    CodeValue && Description && !known.has(CodeValue) ? [{ CodeValue, CodeSystem: "SNOMEDCT", Description }] : [],
  );
  const chosen = {
    Frequent: UsedStatusCodes,
    All: [...UserCodes, ...NonUserCodes],
    User: UserCodes,
    "Non-user": NonUserCodes,
  }[filter];
  return byWords([...own, ...before, ...chosen]);
}
export function interventionCodes(tobacco: Tobacco, filter: InterventionFilter): Code[] {
  const { CounselingCodes, MedicationCodes, UsedInterventionCodes } = tobacco;
  return byWords(
    {
      Frequent: UsedInterventionCodes,
      All: [...CounselingCodes, ...MedicationCodes],
      Counsel: CounselingCodes,
      Med: MedicationCodes,
    }[filter],
  );
}
