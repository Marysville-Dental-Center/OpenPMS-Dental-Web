// SPDX-License-Identifier: AGPL-3.0-or-later
// Every save of the page. What is on the screen comes back with each.
import type { Operations } from "../../api/types";
import { type Saved, useSave } from "../../app/saving";
import type { Medical } from "./reading";

type Body<Name extends keyof Operations> = Operations[Name] extends { Body: infer B } ? B : never;
type ETag = string | undefined;
export type AnySaved = Saved<keyof Operations>;

/** A record of one of the lists: added, changed (only the fields that are sent), taken away. */
export interface Saver<New, Change> {
  add: (body: New) => Promise<AnySaved>;
  change: (key: number, body: Change, etag: ETag) => Promise<AnySaved>;
  remove: (key: number, etag: ETag) => Promise<AnySaved>;
}

export function useAllergies({ screens }: Medical): Saver<Body<"createAllergy">, Body<"updateAllergy">> & {
  convert: (key: number, body: Body<"convertPatientAllergy">, etag: ETag) => Promise<AnySaved>;
} {
  const { save: add } = useSave("createAllergy");
  const { save: change } = useSave("updateAllergy");
  const { save: remove } = useSave("deleteAllergy");
  const { save: convert } = useSave("convertPatientAllergy");
  const at = (AllergyNum: number) => ({ Path: { AllergyNum } });
  return {
    add: (Body) => add({ Body }, { screens }),
    change: (key, Body, etag) => change({ ...at(key), Body }, { etag, screens }),
    remove: (key, etag) => remove(at(key), { etag, screens }),
    convert: (key, Body, etag) => convert({ ...at(key), Body }, { etag, screens }),
  };
}

export function useProblems({ screens }: Medical): Saver<Body<"createDisease">, Body<"updateDisease">> & {
  convert: (key: number, body: Body<"convertPatientProblem">, etag: ETag) => Promise<AnySaved>;
} {
  const { save: add } = useSave("createDisease");
  const { save: change } = useSave("updateDisease");
  const { save: remove } = useSave("deleteDisease");
  const { save: convert } = useSave("convertPatientProblem");
  const at = (DiseaseNum: number) => ({ Path: { DiseaseNum } });
  return {
    add: (Body) => add({ Body }, { screens }),
    change: (key, Body, etag) => change({ ...at(key), Body }, { etag, screens }),
    remove: (key, etag) => remove(at(key), { etag, screens }),
    convert: (key, Body, etag) => convert({ ...at(key), Body }, { etag, screens }),
  };
}

export function useMedications({ screens }: Medical): Saver<Body<"createMedicationPat">, Body<"updateMedicationPat">> {
  const { save: add } = useSave("createMedicationPat");
  const { save: change } = useSave("updateMedicationPat");
  const { save: remove } = useSave("deleteMedicationPat");
  const at = (MedicationPatNum: number) => ({ Path: { MedicationPatNum } });
  return {
    add: (Body) => add({ Body }, { screens }),
    change: (key, Body, etag) => change({ ...at(key), Body }, { etag, screens }),
    remove: (key, etag) => remove(at(key), { etag, screens }),
  };
}

export function useRelatives({ screens }: Medical): Saver<Body<"createFamilyHealth">, Body<"updateFamilyHealth">> {
  const { save: add } = useSave("createFamilyHealth");
  const { save: change } = useSave("updateFamilyHealth");
  const { save: remove } = useSave("deleteFamilyHealth");
  const at = (FamilyHealthNum: number) => ({ Path: { FamilyHealthNum } });
  return {
    add: (Body) => add({ Body }, { screens }),
    change: (key, Body, etag) => change({ ...at(key), Body }, { etag, screens }),
    remove: (key, etag) => remove(at(key), { etag, screens }),
  };
}

/** One operation for a new exam and one that is there; it takes the whole. */
export function useVitals({ screens }: Medical): Saver<Body<"saveVitalsign">, Body<"saveVitalsign">> {
  const { save } = useSave("saveVitalsign");
  const { save: remove } = useSave("deleteVitalsign");
  return {
    add: (Body) => save({ Body }, { screens }),
    change: (VitalsignNum, Body, etag) => save({ Body: { ...Body, VitalsignNum } }, { etag, screens }),
    remove: (VitalsignNum, etag) => remove({ Path: { VitalsignNum } }, { etag, screens }),
  };
}

export function useAssessments({
  screens,
}: Medical): Saver<Body<"createEhrMeasureEvent">, Body<"updateEhrMeasureEvent">> {
  const { save: add } = useSave("createEhrMeasureEvent");
  const { save: change } = useSave("updateEhrMeasureEvent");
  const { save: remove } = useSave("deleteEhrMeasureEvent");
  const at = (EhrMeasureEventNum: number) => ({ Path: { EhrMeasureEventNum } });
  return {
    add: (Body) => add({ Body }, { screens }),
    change: (key, Body, etag) => change({ ...at(key), Body }, { etag, screens }),
    remove: (key, etag) => remove(at(key), { etag, screens }),
  };
}

export function useInterventions({ screens }: Medical): Saver<Body<"createIntervention">, Body<"updateIntervention">> {
  const { save: add } = useSave("createIntervention");
  const { save: change } = useSave("updateIntervention");
  const { save: remove } = useSave("deleteIntervention");
  const at = (InterventionNum: number) => ({ Path: { InterventionNum } });
  return {
    add: (Body) => add({ Body }, { screens }),
    change: (key, Body, etag) => change({ ...at(key), Body }, { etag, screens }),
    remove: (key, etag) => remove(at(key), { etag, screens }),
  };
}

/** The patient's own fields of this page. */
export function useInfo({ PatNum, screens }: Medical) {
  const { save, isSaving } = useSave("saveMedicalHistory");
  return {
    isSaving,
    save: (Body: Body<"saveMedicalHistory">) => save({ Path: { PatNum }, Body }, { screens }),
  };
}
