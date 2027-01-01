// SPDX-License-Identifier: AGPL-3.0-or-later
// The fields of each record as its panel has them, what has to be right about them, and how they go to the API.
import type { Operations, Schemas } from "../../api/types";
import { type Day, shortDate } from "../../ui/dates";
import type { Faults } from "./form";
import type { Allergy, Assessment, History, Intervention, Medication, Problem, Relative, Vitals } from "./history";

type Body<Name extends keyof Operations> = Operations[Name] extends { Body: infer B } ? B : never;

// ---- Allergy -------------------------------------------------------------------------------------------------------------------------

export interface AllergyFields {
  AllergyDefNum: number | null;
  Reaction: string;
  DateAdverseReaction: Day | null;
  SnomedReaction: string;
  StatusIsActive: boolean;
}
export const allergyFields = (one: Partial<Allergy> = {}): AllergyFields => ({
  AllergyDefNum: one.AllergyDefNum ?? null,
  Reaction: one.Reaction ?? "",
  DateAdverseReaction: one.DateAdverseReaction ?? null,
  SnomedReaction: one.SnomedReaction ?? "",
  StatusIsActive: one.StatusIsActive ?? true,
});
export const allergyFaults = ({ AllergyDefNum }: AllergyFields): Faults<AllergyFields> => ({
  AllergyDefNum: AllergyDefNum ? null : "Please select an allergy.",
});

// ---- Medication ----------------------------------------------------------------------------------------------------------------------

export interface MedicationFields {
  MedicationNum: number | null;
  RxCui: number;
  PatNote: string;
  DateStart: Day | null;
  DateStop: Day | null;
  ProvNum: number | null;
}
export const medicationFields = (one: Partial<Medication> = {}): MedicationFields => ({
  MedicationNum: one.MedicationNum ?? null,
  RxCui: one.RxCui ?? 0,
  PatNote: one.PatNote ?? "",
  DateStart: one.DateStart ?? null,
  DateStop: one.DateStop ?? null,
  ProvNum: one.ProvNum ?? null,
});

// ---- Problem -------------------------------------------------------------------------------------------------------------------------

export interface ProblemFields {
  ProbStatus: Schemas["ProblemStatus"];
  DateStart: Day | null;
  DateStop: Day | null;
  PatNote: string;
  SnomedProblemType: string;
  FunctionStatus: Schemas["FunctionalStatus"];
}
/** An empty code is a problem too. */
const problemCode = "55607006";
export const problemFields = (one: Partial<Problem> = {}): ProblemFields => ({
  ProbStatus: one.ProbStatus ?? "Active",
  DateStart: one.DateStart ?? null,
  DateStop: one.DateStop ?? null,
  PatNote: one.PatNote ?? "",
  SnomedProblemType: one.SnomedProblemType || problemCode,
  FunctionStatus: one.FunctionStatus ?? "Problem",
});
export const problemStatuses = ["Active", "Resolved", "Inactive"] as const;
export const problemTypes = [
  { value: problemCode, text: "Problem" },
  { value: "404684003", text: "Finding" },
  { value: "409586006", text: "Complaint" },
  { value: "282291009", text: "Diagnosis" },
  { value: "64572001", text: "Condition" },
  { value: "248536006", text: "Functional Limitation" },
  { value: "418799008", text: "Symptom" },
] as const;
export const functionalStatuses = [
  { value: "Problem", text: "Problem" },
  { value: "CognitiveResult", text: "Cognitive Result" },
  { value: "CognitiveProblem", text: "Cognitive Problem" },
  { value: "FunctionalResult", text: "Functional Result" },
  { value: "FunctionalProblem", text: "Functional Problem" },
] as const;

// ---- Family health -------------------------------------------------------------------------------------------------------------------

export interface RelativeFields {
  Relationship: Schemas["FamilyRelationship"];
  PersonName: string;
  DiseaseDefNum: number | null;
}
export const relativeFields = (one: Partial<Relative> = {}): RelativeFields => ({
  Relationship: one.Relationship ?? "Parent",
  PersonName: one.PersonName ?? "",
  DiseaseDefNum: one.DiseaseDefNum ?? null,
});
export const relationships = ["Parent", "Sibling", "Offspring"] as const;
export const relativeFaults = ({ PersonName, DiseaseDefNum }: RelativeFields): Faults<RelativeFields> => ({
  PersonName: PersonName.trim() ? null : "Name required.",
  DiseaseDefNum: DiseaseDefNum ? null : "Problem required.",
});

// ---- Vital signs ---------------------------------------------------------------------------------------------------------------------

export interface VitalsFields {
  DateTaken: Day | null;
  BpSystolic: string;
  BpDiastolic: string;
  Pulse: string;
  Height: string;
  Weight: string;
  HeightExamCode: string;
  WeightExamCode: string;
  Documentation: string;
  IsPregnant: boolean;
  /** Of a pregnancy that the patient's problems don't have yet, where the practice has no usual one. */
  DiseaseDefNum: number | null;
}
const typedNumber = (number: number | undefined) => (number ? String(number) : "");
export const vitalsFields = (one: Partial<Vitals> = {}): VitalsFields => ({
  DateTaken: one.DateTaken ?? null,
  BpSystolic: typedNumber(one.BpSystolic),
  BpDiastolic: typedNumber(one.BpDiastolic),
  Pulse: typedNumber(one.Pulse),
  Height: typedNumber(one.Height),
  Weight: typedNumber(one.Weight),
  HeightExamCode: one.HeightExamCode ?? "",
  WeightExamCode: one.WeightExamCode ?? "",
  Documentation: one.Documentation ?? "",
  IsPregnant: Boolean(one.PregDiseaseNum),
  DiseaseDefNum: null,
});
/** What was typed as a number; nothing is 0, as the API has it for what wasn't taken. `null`: it is none. */
export function numberIn(text: string, isWhole: boolean): number | null {
  const typed = text.trim();
  if (!typed) return 0;
  return (isWhole ? /^\d{1,9}$/ : /^\d{1,6}([.,]\d{1,4})?$/).test(typed) ? Number(typed.replace(",", ".")) : null;
}
export function vitalsFaults(mine: VitalsFields, birthdate: Day | null | undefined): Faults<VitalsFields> {
  const fault = (text: string, isWhole: boolean, words: string) => (numberIn(text, isWhole) === null ? words : null);
  const isBefore = mine.DateTaken !== null && birthdate && mine.DateTaken < birthdate;
  return {
    DateTaken: !mine.DateTaken
      ? "Please enter a date."
      : isBefore
        ? `Exam date cannot be before the patient's birthdate, ${shortDate(birthdate)}.`
        : null,
    Height: fault(mine.Height, false, "Please fix height first."),
    Weight: fault(mine.Weight, false, "Please fix weight first."),
    BpSystolic: fault(mine.BpSystolic, true, "Please fix BP first."),
    BpDiastolic: fault(mine.BpDiastolic, true, "Please fix BP first."),
    Pulse: fault(mine.Pulse, true, "Please fix Pulse first."),
  };
}
/** The operation takes the whole exam. What was recorded as not performed for it stays as it is. */
export const vitalsBody = (mine: VitalsFields, PatNum: number): Body<"saveVitalsign"> => ({
  PatNum,
  DateTaken: mine.DateTaken ?? "",
  Height: numberIn(mine.Height, false) ?? 0,
  Weight: numberIn(mine.Weight, false) ?? 0,
  BpSystolic: numberIn(mine.BpSystolic, true) ?? 0,
  BpDiastolic: numberIn(mine.BpDiastolic, true) ?? 0,
  Pulse: numberIn(mine.Pulse, true) ?? 0,
  ...(mine.HeightExamCode && { HeightExamCode: mine.HeightExamCode }),
  ...(mine.WeightExamCode && { WeightExamCode: mine.WeightExamCode }),
  Documentation: mine.Documentation,
  IsPregnant: mine.IsPregnant,
  ...(mine.IsPregnant && mine.DiseaseDefNum && { DiseaseDefNum: mine.DiseaseDefNum }),
});
export const heightCodes = ["8302-2", "3137-7", "3138-5", "8306-3", "8307-1", "8308-9"] as const;
export const weightCodes = ["29463-7", "18833-4", "3141-9", "3142-7", "8350-1", "8351-9"] as const;

// ---- Medical Info --------------------------------------------------------------------------------------------------------------------

export interface InfoFields {
  MedUrgNote: string;
  Medical: string;
  MedicalComp: string;
  Service: string;
}
/** Both line ends are one: a note from the old window is not changed by being looked at. */
const lines = (text: string | undefined) => (text ?? "").replace(/\r\n/g, "\n");
export const infoFields = ({ Patient, PatientNote }: History): InfoFields => ({
  MedUrgNote: lines(Patient.MedUrgNote),
  Medical: lines(PatientNote.Medical),
  MedicalComp: lines(PatientNote.MedicalComp),
  Service: lines(PatientNote.Service),
});

// ---- Tobacco use ---------------------------------------------------------------------------------------------------------------------

export interface AssessmentFields {
  day: Day | null;
  /** Minutes after midnight in the practice. */
  time: number | null;
  MoreInfo: string;
  DateStartTobacco: Day | null;
  TobaccoCessationDesire: string;
}
export const assessmentFields = (one: Assessment, at: { day: Day; minutes: number } | null): AssessmentFields => ({
  day: at?.day ?? null,
  time: at?.minutes ?? null,
  MoreInfo: one.MoreInfo ?? "",
  DateStartTobacco: one.DateStartTobacco ?? null,
  TobaccoCessationDesire: typedNumber(one.TobaccoCessationDesire),
});
export const assessmentFaults = (mine: AssessmentFields, before: AssessmentFields): Faults<AssessmentFields> => {
  const desire = numberIn(mine.TobaccoCessationDesire, true);
  return {
    day: mine.day || !before.day ? null : "Please enter a valid date time.",
    time: mine.time !== null || !mine.day ? null : "Please enter a valid date time.",
    TobaccoCessationDesire: desire === null || desire > 10 ? "Enter a number from 1 to 10." : null,
  };
};

export interface InterventionFields {
  DateEntry: Day | null;
  Note: string;
  IsPatDeclined: boolean;
}
export const interventionFields = (one: Partial<Intervention>): InterventionFields => ({
  DateEntry: one.DateEntry ?? null,
  Note: one.Note ?? "",
  IsPatDeclined: one.IsPatDeclined ?? false,
});
export const interventionFaults = ({ DateEntry }: InterventionFields): Faults<InterventionFields> => ({
  DateEntry: DateEntry ? null : "Please enter a date.",
});

/** So many lines a field is high that nothing of what stands in it is hidden: how a drug is taken is never cut off. */
export const linesOf = (text: string, least: number): number => {
  const needed = text.split("\n").reduce((sum, line) => sum + Math.max(1, Math.ceil(line.length / 40)), 0);
  return Math.min(14, Math.max(least, needed));
};
