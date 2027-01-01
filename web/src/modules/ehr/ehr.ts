// SPDX-License-Identifier: AGPL-3.0-or-later
// The parts of the EHR page and the words of their records.
import type { Schemas } from "../../api/types";
import type { MarkKind } from "../../ui/Mark";

export type Vaccine = Schemas["VaccinePatWhole"];
export type Observation = Schemas["VaccineObs"];
export type Amendment = Schemas["EhrAmendment"];
export type Encounter = Schemas["Encounter"];
export type CarePlan = Schemas["EhrCarePlan"];
export type MeasureEvent = Schemas["EhrMeasureEvent"];
export type EventType = Schemas["EhrMeasureEventType"];
export type Reminder = Schemas["ReminderRule"];
export type MedicalOrder = Schemas["MedicalOrder"];
export type Intervention = Schemas["Intervention"];
export type NotPerformed = Schemas["EhrNotPerformed"];

// ---- The list at the left ------------------------------------------------------------------------------------------------------------

/** In the order of the picture. `waits`: why it is only in the Windows app today. */
export const parts = [
  { id: "measures", name: "Measures" },
  {
    id: "clinical-summary",
    name: "Clinical Summ.",
    waits: "The web app doesn't make the document of a visit yet.",
  },
  {
    id: "summary-of-care",
    name: "Summary of Care",
    waits: "The web app doesn't make, read or compare these documents yet.",
  },
  { id: "care-plans", name: "Care Plans" },
  { id: "encounters", name: "Encounters" },
  { id: "interventions", name: "Interventions" },
  { id: "not-performed", name: "Not Performed" },
  { id: "vaccines", name: "Vaccines" },
  { id: "amendments", name: "Amendments" },
  { id: "electronic-copy", name: "Electronic Copy" },
  { id: "reminders", name: "Reminders" },
  { id: "education", name: "Education Resources" },
  { id: "orders-2011", name: "Labs/Rads 2011" },
] as const;
export type Part = (typeof parts)[number]["id"] | "events";
export const firstPart: Part = "vaccines";
/** What stands in the address. Edit Events is under "…" and not in the list. */
export const partOf = (text: string | undefined): Part =>
  text === "events" ? "events" : (parts.find((one) => one.id === text)?.id ?? firstPart);

// ---- Words ---------------------------------------------------------------------------------------------------------------------------

/** The API's names of codes as words: "HistoricalOtherProvider", "CPOE_MedOrdered". */
export const spaced = (name: string): string => name.replaceAll("_", " ").replace(/([a-z\d])([A-Z])/g, "$1 $2");
export const choicesOf = <T extends string>(names: readonly T[]): { value: T; text: string }[] =>
  names.map((value) => ({ value, text: spaced(value) }));

export const completions = ["Complete", "Refused", "NotAdministered", "PartiallyAdministered"] as const;
export const refusals = ["None", "ParentalDecision", "ReligiousExemption", "Other", "PatientDecision"] as const;
export const administrationNotes = [
  "NewRecord",
  "HistoricalSourceUnknown",
  "HistoricalOtherProvider",
  "HistoricalParentsWrittenRecord",
  "HistoricalParentsRecall",
  "HistoricalOtherRegistry",
  "HistoricalBirthCertificate",
  "HistoricalSchoolRecord",
  "HistoricalPublicAgency",
] as const;
export const actions = ["Add", "Delete", "Update"] as const;
export const routes = [
  "None",
  "Intradermal",
  "Intramuscular",
  "Nasal",
  "Intravenous",
  "Oral",
  "Other",
  "Subcutaneous",
  "Transdermal",
] as const;
export const sites = [
  "None",
  "LeftThigh",
  "LeftArm",
  "LeftDeltoid",
  "LeftGluteousMedius",
  "LeftVastusLateralis",
  "LeftLowerForearm",
  "RightArm",
  "RightThigh",
  "RightVastusLateralis",
  "RightGluteousMedius",
  "RightDeltoid",
  "RightLowerForearm",
] as const;
export const questions = [
  "DatePublished",
  "DatePresented",
  "DatePrecautionExpiration",
  "Precaution",
  "DatePrecautionEffective",
  "TypeOf",
  "FundsPurchasedWith",
  "DoseNumber",
  "NextDue",
  "DateDue",
  "DateEarliestAdminister",
  "ReasonForcast",
  "Reaction",
  "ComponentType",
  "TakeResponseType",
  "DateTakeResponse",
  "ScheduleUsed",
  "Series",
  "DoseValidity",
  "NumDosesPrimary",
  "StatusInSeries",
  "DiseaseWithImmunity",
  "Indication",
  "FundPgmEligCat",
  "DocumentType",
] as const;
export const valueTypes = ["Coded", "Dated", "Numeric", "Text", "DateAndTime"] as const;
export const codeSystems = ["CVX", "HL70064", "SCT"] as const;
export const sources = ["Patient", "Provider", "Organization", "Other"] as const;

// ---- Vaccines ------------------------------------------------------------------------------------------------------------------------

export const vaccineText = (
  { VaccineDefNum, Note = "" }: Vaccine,
  defs: readonly { VaccineDefNum: number; VaccineName: string }[],
): string =>
  VaccineDefNum
    ? (defs.find((one) => one.VaccineDefNum === VaccineDefNum)?.VaccineName ?? "(vaccine deleted)")
    : `Not administered: ${Note}`;

/** One observation as it is edited. `group`: those with the same number belong together. */
export interface ObservationRow {
  stored: Observation | undefined;
  changes: Partial<Observation>;
  group: number;
}
export const observationOf = ({ stored, changes }: ObservationRow): Partial<Observation> => ({ ...stored, ...changes });

/** A stored group has the number of its first observation. */
export const observationRows = (observations: readonly Observation[]): readonly ObservationRow[] =>
  observations.map((stored) => ({
    stored,
    changes: {},
    group: observations.findIndex((one) => one.VaccineObsNum === (stored.VaccineObsNumGroup || stored.VaccineObsNum)),
  }));

/**
 * Somebody else saved the vaccine meanwhile. Their new observations join mine, or saving mine would delete them; what they deleted goes, but
 * for one that I have changed, which becomes a new one.
 */
export function overNewer(
  rows: readonly ObservationRow[],
  base: readonly Observation[],
  current: readonly Observation[],
): readonly ObservationRow[] {
  if (base === current) return rows;
  const free = Math.max(0, ...rows.map((one) => one.group)) + 1;
  const mine = rows.flatMap((row): ObservationRow[] => {
    if (!row.stored) return [row];
    const { VaccineObsNum, VaccineObsNumGroup: _, VaccinePatNum: __, ...before } = row.stored;
    const now = current.find((one) => one.VaccineObsNum === VaccineObsNum);
    if (now) return [{ ...row, stored: now }];
    const isChanged = Object.keys(row.changes).length > 0;
    return isChanged ? [{ stored: undefined, changes: { ...before, ...row.changes }, group: row.group }] : [];
  });
  const theirs = observationRows(current).filter(
    ({ stored }) => !base.some((one) => one.VaccineObsNum === stored?.VaccineObsNum),
  );
  return [
    ...mine,
    ...theirs.map((row) => ({
      ...row,
      group:
        mine.find((one) => one.stored?.VaccineObsNum === row.stored?.VaccineObsNumGroup)?.group ?? free + row.group,
    })),
  ];
}

/** Whether somebody else has changed or deleted an observation that I have changed too. */
export const isOverTheirs = (
  rows: readonly ObservationRow[],
  base: readonly Observation[],
  current: readonly Observation[],
): boolean =>
  rows.some(({ stored, changes }) => {
    if (!stored || Object.keys(changes).length === 0) return false;
    const of = (all: readonly Observation[]) =>
      JSON.stringify(all.find((one) => one.VaccineObsNum === stored.VaccineObsNum));
    return of(base) !== of(current);
  });

/** "Group 1" where there are several in it; nothing for one on its own. */
export function groupNames(rows: readonly ObservationRow[]): readonly string[] {
  const shared = [...new Set(rows.map((one) => one.group))].filter(
    (group) => rows.filter((one) => one.group === group).length > 1,
  );
  return rows.map(({ group }) => (shared.includes(group) ? `Group ${shared.indexOf(group) + 1}` : ""));
}

/** Every one is named, as one that is left out is deleted; and every one says its group, as it would be on its own otherwise. */
export const observationsBody = (rows: readonly ObservationRow[]): Schemas["VaccineObsSave"][] =>
  rows.map(({ stored, changes, group }) => ({
    ...changes,
    ...(stored?.VaccineObsNum && { VaccineObsNum: stored.VaccineObsNum }),
    Group: group < 0 ? rows.length : group,
  }));

/** What is missing in an observation, in the words of the old window. */
export function observationFault({
  ValType = "Coded",
  ValReported = "",
  UcumCode = "",
  IdentifyingCode,
  MethodCode = "",
}: Partial<Observation>): string | null {
  const value = ValReported.trim();
  if (!value) return "Missing value.";
  if (ValType === "Dated" && Number.isNaN(Date.parse(value))) return "Value must be a valid date.";
  if (ValType === "DateAndTime" && Number.isNaN(Date.parse(value))) return "Value must be a valid date and time.";
  if (ValType === "Numeric" && !/^-?\d+(?:\.\d+)?$/.test(value)) return "Value must be a valid number.";
  if (ValType === "Numeric" && !UcumCode) return "Missing units.";
  if (IdentifyingCode === "FundPgmEligCat" && !MethodCode.trim()) return "Missing method code.";
  return null;
}

// ---- Amendments ----------------------------------------------------------------------------------------------------------------------

export function amendmentState({ IsAccepted }: Amendment): { text: string; kind: MarkKind } {
  if (IsAccepted === "Yes") return { text: "Accepted", kind: "good" };
  if (IsAccepted === "No") return { text: "Denied", kind: "plain" };
  return { text: "Requested", kind: "attention" };
}

// ---- Events --------------------------------------------------------------------------------------------------------------------------

export const eventsOf = (events: readonly MeasureEvent[], ...types: readonly EventType[]): readonly MeasureEvent[] =>
  events
    .filter((one) => one.EventType && types.includes(one.EventType))
    .toSorted((one, other) => (other.DateTEvent ?? "").localeCompare(one.DateTEvent ?? ""));

/** A copy that is given without having been asked for in the last five days counts as asked for now. */
export const lacksRequest = (events: readonly MeasureEvent[], since: string): boolean =>
  !events.some((one) => one.EventType === "ElectronicCopyRequested" && (one.DateTEvent ?? "").slice(0, 10) >= since);

/** What the rule goes by, with the name of what it is about. */
export function criterionText(
  { ReminderCriterion = "Problem", CriterionFK = 0, CriterionValue = "" }: Reminder,
  names: Partial<Record<Schemas["EhrCriterion"], (number: number) => string | undefined>>,
): string {
  const gone: Partial<Record<Schemas["EhrCriterion"], string>> = {
    Problem: "(problem deleted)",
    Medication: "(medication deleted)",
    Allergy: "(allergy deleted)",
  };
  const find = names[ReminderCriterion];
  if (gone[ReminderCriterion]) return `${ReminderCriterion} = ${find?.(CriterionFK) ?? gone[ReminderCriterion]}`;
  return ReminderCriterion === "Gender"
    ? `Gender is ${CriterionValue}`
    : `${spaced(ReminderCriterion)} ${CriterionValue}`;
}

export const eventTypes = [
  "EducationProvided",
  "OnlineAccessProvided",
  "ElectronicCopyRequested",
  "ElectronicCopyProvidedToPt",
  "ClinicalSummaryProvidedToPt",
  "ReminderSent",
  "MedicationReconcile",
  "SummaryOfCareProvidedToDr",
  "TobaccoUseAssessed",
  "TobaccoCessation",
  "CurrentMedsDocumented",
  "CPOE_MedOrdered",
  "CPOE_LabOrdered",
  "CPOE_RadOrdered",
  "SummaryOfCareProvidedToDrElectronic",
  "SecureMessageFromPat",
  "DrugDrugInteractChecking",
  "DrugFormularyChecking",
  "ProtectElectHealthInfo",
  "ImmunizationRegistries",
  "SyndromicSurveillance",
  "PatientList",
  "ClinicalInterventionRules",
] as const satisfies readonly EventType[];

// ---- Observations of an appointment (FormEhrAptObses) --------------------------------------------------------------------------------

export type AptObservation = Schemas["EhrAptObs"];
export const aptQuestions = [
  ["BodyTemp", "Body Temp"],
  ["DateIllnessOrInjury", "Date Illness Or Injury"],
  ["PatientAge", "Patient Age"],
  ["PrelimDiag", "Prelim Diag"],
  ["TriageNote", "Triage Note"],
  ["OxygenSaturation", "Oxygen Saturation"],
  ["CheifComplaint", "Chief Complaint"],
  ["TreatFacilityID", "Treat Facility ID"],
  ["TreatFacilityLocation", "Treat Facility Location"],
  ["VisitType", "Visit Type"],
] as const;
export const aptValueTypes = ["Address", "Coded", "DateAndTime", "Numeric", "Text"] as const;
export const aptQuestionText = (question: AptObservation["IdentifyingCode"]): string =>
  aptQuestions.find(([name]) => name === question)?.[1] ?? "";

/** The fields of one. What doesn't belong to its kind of value is left out of them. */
export interface AptFields {
  IdentifyingCode: NonNullable<AptObservation["IdentifyingCode"]>;
  ValType: NonNullable<AptObservation["ValType"]>;
  ValReported: string;
  ValCodeSystem: string;
  UcumCode: string;
}
/** With another kind of value the old value goes, as in the Windows app. */
export const withType = (ValType: AptFields["ValType"]): Partial<AptFields> => ({
  ValType,
  ValReported: "",
  ValCodeSystem: ValType === "Coded" ? "LOINC" : "",
  UcumCode: "",
});
export const aptFaults = ({ IdentifyingCode, ValType, ValReported }: AptFields) => ({
  ValType:
    (ValType === "Address") !== (IdentifyingCode === "TreatFacilityLocation")
      ? "Value type Address must be used with question Treat Facility Location."
      : null,
  ValReported:
    ValType === "Address" || ValReported.trim() ? null : ValType === "Coded" ? "Missing value code." : "Missing value.",
});
