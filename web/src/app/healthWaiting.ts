// SPDX-License-Identifier: AGPL-3.0-or-later
// What a patient has said on a form about allergies, problems and medications, and staff have not looked at yet (with the server after 1.0.0: feature
// `HealthWaiting` on `/eforms`). It stands wherever those lists stand, in the same words: a list that is empty or says "none" doesn't know of it.
import type { Schemas } from "../api/types";
import { useApi } from "./data";
import { hasFeature } from "./picking/server";
import { addressFor } from "./places";
import { useRights } from "./rights";

/** The specification that our types are made from doesn't have these yet, so they stand here, and nowhere else. */
export interface Answer {
  Reason: string;
  /** Left out for an answer that names none. */
  Name?: string;
  /** The entry of the chart that it is about. */
  AllergyNum?: number;
  DiseaseNum?: number;
  MedicationPatNum?: number;
}
export type Kind = "Allergies" | "Problems" | "Medications";
export type HealthWaiting = Record<Kind, number> & {
  /** Left out where only the counts are told. */
  Forms?: readonly ({ EFormNum: number; Description: string } & Record<Kind, readonly Answer[]>)[];
};
const feature = ["/eforms", "HealthWaiting"] as const;
/** `undefined`: an answer without it, as from a server that doesn't know it. `null`: nothing waits. */
export const waitingIn = (answer: object | undefined): HealthWaiting | null | undefined =>
  (answer as { HealthWaiting?: HealthWaiting | null } | undefined)?.HealthWaiting;

// ---- In words ---------------------------------------------------------------------------------------------------------------------------

export const notInChart = "From a form, not in the chart yet";
export const toLookAt = "From a form, to be looked at";
export const kinds: readonly Kind[] = ["Allergies", "Problems", "Medications"];
const single: Readonly<Record<Kind, string>> = { Allergies: "allergy", Problems: "problem", Medications: "medication" };
const counted = (count: number, kind: Kind): string => `${count} ${count === 1 ? single[kind] : kind.toLowerCase()}`;

/** Of one list: what the chart lacks, and what it has in another way. Empty: nothing. */
export interface Waits {
  missing: readonly string[];
  other: readonly string[];
}
const nothingWaits: Waits = { missing: [], other: [] };
/** How many of a list. */
export const countOf = ({ missing, other }: Waits): number => missing.length + other.length;
export const isAny = (waits: Waits): boolean => countOf(waits) > 0;

/**
 * By name. `isInChart`: whether this entry of the patient's is there and active. Whatever isn't known to be in the chart counts as missing, also for a
 * reason that came later than this page.
 */
export function waitsOf(
  waiting: HealthWaiting | null | undefined,
  kind: Kind,
  isInChart: (answer: Answer) => boolean,
): Waits {
  if (!waiting || waiting[kind] === 0) return nothingWaits;
  const answers = waiting.Forms?.flatMap((one) => one[kind]) ?? [];
  if (answers.length === 0) return { missing: [], other: [counted(waiting[kind], kind)] };
  const missing = new Set<string>();
  const other = new Set<string>();
  let nameless = 0;
  for (const one of answers) {
    const name = one.Name?.trim();
    if (one.Reason === "none_and_named") other.add('"None", and others as well');
    else if (!name) nameless++;
    else if (one.Reason === "would_make_inactive" || one.Reason === "none_while_active")
      other.add(`${name} (the form says no, the chart has it)`);
    else (isInChart(one) ? other : missing).add(name);
  }
  if (nameless > 0) missing.add(`${counted(nameless, kind)} without a name`);
  return { missing: [...missing], other: [...other] };
}

/** Where only the counts are told: "From a form, to be looked at: 1 allergy, 2 problems". Empty: nothing waits. */
export function countWords(waiting: Readonly<Record<Kind, number>> | null | undefined): string {
  const all = kinds.flatMap((kind) => (waiting?.[kind] ? [counted(waiting[kind], kind)] : []));
  return all.length > 0 ? `${toLookAt}: ${all.join(", ")}` : "";
}

/** A sentence for each of the two, for a place that has text only. */
export const waitsText = ({ missing, other }: Waits): readonly string[] => [
  ...(missing.length > 0 ? [`${notInChart}: ${missing.join(", ")}`] : []),
  ...(other.length > 0 ? [`${toLookAt}: ${other.join(", ")}`] : []),
];

// ---- Of a patient -----------------------------------------------------------------------------------------------------------------------

/** The patient's health history as one read, which each page of a patient has. */
export const useHealthHistory = (PatNum: number, isOn: boolean) =>
  useApi(
    "getChartHealthHistory",
    { Path: { PatNum } },
    { isOn, old: { types: ["patient.*", "patientnote.*", "allergy.*", "allergydef.*"], PatNum } },
  );

export interface FormWaits {
  /** `none`: the server doesn't know of it, and everything is as without it. `hidden`: it isn't told to this person. */
  is: "none" | "hidden" | "looking" | "failed" | "read";
  of: Readonly<Record<Kind, Waits>>;
  /** Where staff decide: the import of the form, or the patient's forms where it is more than one. */
  address: string | null;
  isSeveral: boolean;
  readAgain: () => void;
}
const nothingAtAll = { Allergies: nothingWaits, Problems: nothingWaits, Medications: nothingWaits };

type History = Pick<Schemas["MedicalHistory"], "Problems" | "Medications"> & { Allergies: Schemas["Allergy"][] };
const aDay = 86_400_000;
/** A medication with an end that has passed, wherever the practice is. Until then it counts as one that the patient takes. */
const hasEnded = (day: string | null | undefined): boolean =>
  Boolean(day && day >= "1880" && Date.parse(day.slice(0, 10)) < Date.now() - 2 * aDay);
/** Whether an answer on a form is about an entry of the chart that is active. */
function activeIn({ Allergies, Problems, Medications }: History): (answer: Answer) => boolean {
  const allergies = new Set(Allergies.filter((one) => one.StatusIsActive !== false).map((one) => one.AllergyNum));
  const problems = new Set(Problems.filter((one) => one.ProbStatus === "Active").map((one) => one.DiseaseNum));
  const medications = new Set(Medications.filter((one) => !hasEnded(one.DateStop)).map((one) => one.MedicationPatNum));
  return ({ AllergyNum = 0, DiseaseNum = 0, MedicationPatNum = 0 }) =>
    allergies.has(AllergyNum) || problems.has(DiseaseNum) || medications.has(MedicationPatNum);
}
const listsOf = (health: Schemas["ChartModuleHealthHistory"]): History => ({
  Allergies: health.Allergies.map(({ Allergy }) => Allergy),
  Problems: health.Problems.map(({ Disease }) => Disease),
  Medications: health.Medications.map(({ MedicationPat }) => MedicationPat),
});

/**
 * What waits for this patient, with the names. The health history has it with a later server; until then the medical history is read beside it, and
 * only where the server lists the feature. `isOn`: this person may read the patient's alerts.
 */
export function useFormWaits(PatNum: number | null, isOn: boolean): FormWaits {
  const { missing: lacks, isKnown } = useRights();
  const isServed = hasFeature(useApi("getCapabilities", {}).data?.data.Parts ?? [], ...feature);
  const number = PatNum ?? 0;
  const health = useHealthHistory(number, isOn && number > 0);
  const own = waitingIn(health.data?.data);
  const isHidden = isKnown && Boolean(lacks("ChartModule").needs);
  const isBeside = isOn && isServed && isKnown && !isHidden && health.data !== undefined && own === undefined;
  const medical = useApi(
    "getMedicalHistory",
    // Named apart from the one that the page Medical reads: there it is an opening, and hears of other changes.
    { Path: { PatNum: number }, Query: {} },
    {
      isOn: isBeside,
      isReread: true,
      old: { types: ["allergy.*", "allergydef.*", "disease.*", "medicationpat.*", "eform.*"], PatNum: number },
    },
  );
  const empty = { of: nothingAtAll, address: null, isSeveral: false };
  const readAgain = () => void (health.data === undefined ? health : medical).refetch();
  if (!isServed || !isOn || number === 0) return { is: "none", ...empty, readAgain };
  if (isHidden) return { is: "hidden", ...empty, readAgain };
  const waiting = own === undefined ? medical.data && (waitingIn(medical.data.data) ?? null) : own;
  const lists = own === undefined ? medical.data?.data : health.data && listsOf(health.data.data);
  if (waiting === undefined || !lists) {
    const isFailed = health.error !== null || (isBeside && medical.error !== null);
    return { is: isFailed ? "failed" : "looking", ...empty, readAgain };
  }
  const isInChart = activeIn(lists);
  const of = (kind: Kind) => waitsOf(waiting, kind, isInChart);
  const forms = waiting?.Forms ?? [];
  const all = addressFor("patient-forms", "", number);
  return {
    is: "read",
    of: { Allergies: of("Allergies"), Problems: of("Problems"), Medications: of("Medications") },
    address: waiting && (forms.length === 1 && forms[0] ? `${all}?Import=${forms[0].EFormNum}&Is=eForm` : all),
    isSeveral: forms.length !== 1,
    readAgain,
  };
}
