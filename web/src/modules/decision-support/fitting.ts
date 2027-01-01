// SPDX-License-Identifier: AGPL-3.0-or-later
// Which of the practice's links fit a patient (EduResources.GenerateForPatient), and what the rules are asked about.
import type { Schemas } from "../../api/types";

export type Resource = Schemas["EduResource"];
type Entered = Schemas["EnteredForRules"];

export interface Patients {
  problems: readonly Schemas["Disease"][];
  medications: readonly Schemas["MedicationPat"][];
  allergies: readonly { AllergyDefNum?: number | null; StatusIsActive?: boolean }[];
  /** The SNOMED CT codes of their tobacco assessments. */
  tobacco: ReadonlySet<string>;
  labs: readonly { TestID?: string; ObsValue?: string }[];
  /** LOINC codes of the results of EHR labs. */
  loincs: ReadonlySet<string>;
  /** The RxNorm code of a medication of the practice's list. */
  rxOf: (MedicationNum: number) => number | undefined;
  /** By the practice's clock. */
  today: string;
}

/** Whole numbers only, as in the Windows app: "1,5" or "high" fits nothing. */
const whole = (text: string | undefined): number | null => (/^\s*-?\d+\s*$/.test(text ?? "") ? Number(text) : null);
export function isBeyond(value: string | undefined, limit: string | undefined): boolean {
  const [now, than] = [whole(value), whole(limit?.slice(1))];
  if (now === null || than === null) return false;
  return limit?.startsWith("<") ? now < than : limit?.startsWith(">") ? now > than : false;
}

const isStopped = (day: string | null | undefined, today: string): boolean =>
  Boolean(day && day >= "1880" && day < today);

export function fits(one: Resource, of: Patients): boolean {
  if (one.DiseaseDefNum) return of.problems.some(({ DiseaseDefNum }) => DiseaseDefNum === one.DiseaseDefNum);
  if (one.MedicationNum) {
    const code = of.rxOf(one.MedicationNum);
    return of.medications.some(
      (each) =>
        !isStopped(each.DateStop, of.today) &&
        (each.MedicationNum === one.MedicationNum || (!each.MedicationNum && Boolean(code) && each.RxCui === code)),
    );
  }
  if (one.SmokingSnoMed) return of.tobacco.has(one.SmokingSnoMed);
  if (!one.LabResultID) return false;
  return (
    of.loincs.has(one.LabResultID) ||
    of.labs.some((each) => each.TestID === one.LabResultID && isBeyond(each.ObsValue, one.LabResultCompare))
  );
}

/** What the patient has now. The server counts the rest itself. */
export function askedOf({ problems, medications, allergies, today }: Patients): Entered[] {
  return [
    ...problems
      .filter((one) => one.DiseaseDefNum && one.ProbStatus === "Active")
      .map((one) => ({ Kind: "Problem" as const, DiseaseDefNum: one.DiseaseDefNum ?? 0 })),
    ...medications
      .filter((one) => !isStopped(one.DateStop, today))
      .flatMap((one): Entered[] =>
        one.MedicationNum
          ? [{ Kind: "Medication", MedicationNum: one.MedicationNum }]
          : one.RxCui
            ? [{ Kind: "RxNorm", RxCui: one.RxCui }]
            : [],
      ),
    ...allergies
      .filter((one) => one.AllergyDefNum && one.StatusIsActive !== false)
      .map((one) => ({ Kind: "Allergy" as const, AllergyDefNum: one.AllergyDefNum ?? 0 })),
  ];
}

/** An address of the web, or nothing: what stands in the list may be older than the rule that only such a one goes in. */
export function linkOf(text: string | undefined): string | undefined {
  const given = (text ?? "").trim();
  if (!given) return undefined;
  const whole = /^[a-z][a-z\d+.-]*:/i.test(given) ? given : `https://${given}`;
  return URL.canParse(whole) && /^https?:$/.test(new URL(whole).protocol) ? whole : undefined;
}
