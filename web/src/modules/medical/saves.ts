// SPDX-License-Identifier: AGPL-3.0-or-later
// Every save of the page. What is on the screen comes back with each.
import type { Operations } from "../../api/types";
import { type Saved, type SaveOptions, useSave } from "../../app/saving";
import { during, type Medical } from "./reading";

type Body<Name extends keyof Operations> = Operations[Name] extends { Body: infer B } ? B : never;
type ETag = string | undefined;
export type AnySaved = Saved<keyof Operations>;

/** A record of one of the lists: added, changed (only the fields that are sent), taken away. */
export interface Saver<New, Change> {
  add: (body: New) => Promise<AnySaved>;
  change: (key: number, body: Change, etag: ETag) => Promise<AnySaved>;
  remove: (key: number, etag: ETag) => Promise<AnySaved>;
}

/** One's own save, with which the whole history comes back. */
function useOwnSave<Name extends keyof Operations>(name: Name, { screens }: Medical) {
  const { save, isSaving } = useSave(name);
  return {
    isSaving,
    save: (inputs: Omit<Operations[Name], "Answer">, options: SaveOptions = {}) =>
      during(() => save(inputs, { ...options, screens })),
  };
}

export function useAllergies(medical: Medical): Saver<Body<"createAllergy">, Body<"updateAllergy">> & {
  convert: (key: number, body: Body<"convertPatientAllergy">, etag: ETag) => Promise<AnySaved>;
} {
  const { save: add } = useOwnSave("createAllergy", medical);
  const { save: change } = useOwnSave("updateAllergy", medical);
  const { save: remove } = useOwnSave("deleteAllergy", medical);
  const { save: convert } = useOwnSave("convertPatientAllergy", medical);
  const at = (AllergyNum: number) => ({ Path: { AllergyNum } });
  return {
    add: (Body) => add({ Body }),
    change: (key, Body, etag) => change({ ...at(key), Body }, { etag }),
    remove: (key, etag) => remove(at(key), { etag }),
    convert: (key, Body, etag) => convert({ ...at(key), Body }, { etag }),
  };
}

export function useProblems(medical: Medical): Saver<Body<"createDisease">, Body<"updateDisease">> & {
  convert: (key: number, body: Body<"convertPatientProblem">, etag: ETag) => Promise<AnySaved>;
} {
  const { save: add } = useOwnSave("createDisease", medical);
  const { save: change } = useOwnSave("updateDisease", medical);
  const { save: remove } = useOwnSave("deleteDisease", medical);
  const { save: convert } = useOwnSave("convertPatientProblem", medical);
  const at = (DiseaseNum: number) => ({ Path: { DiseaseNum } });
  return {
    add: (Body) => add({ Body }),
    change: (key, Body, etag) => change({ ...at(key), Body }, { etag }),
    remove: (key, etag) => remove(at(key), { etag }),
    convert: (key, Body, etag) => convert({ ...at(key), Body }, { etag }),
  };
}

export function useMedications(medical: Medical): Saver<Body<"createMedicationPat">, Body<"updateMedicationPat">> {
  const { save: add } = useOwnSave("createMedicationPat", medical);
  const { save: change } = useOwnSave("updateMedicationPat", medical);
  const { save: remove } = useOwnSave("deleteMedicationPat", medical);
  const at = (MedicationPatNum: number) => ({ Path: { MedicationPatNum } });
  return {
    add: (Body) => add({ Body }),
    change: (key, Body, etag) => change({ ...at(key), Body }, { etag }),
    remove: (key, etag) => remove(at(key), { etag }),
  };
}

export function useRelatives(medical: Medical): Saver<Body<"createFamilyHealth">, Body<"updateFamilyHealth">> {
  const { save: add } = useOwnSave("createFamilyHealth", medical);
  const { save: change } = useOwnSave("updateFamilyHealth", medical);
  const { save: remove } = useOwnSave("deleteFamilyHealth", medical);
  const at = (FamilyHealthNum: number) => ({ Path: { FamilyHealthNum } });
  return {
    add: (Body) => add({ Body }),
    change: (key, Body, etag) => change({ ...at(key), Body }, { etag }),
    remove: (key, etag) => remove(at(key), { etag }),
  };
}

/** One operation for a new exam and one that is there; it takes the whole. */
export function useVitals(medical: Medical): Saver<Body<"saveVitalsign">, Body<"saveVitalsign">> {
  const { save } = useOwnSave("saveVitalsign", medical);
  const { save: remove } = useOwnSave("deleteVitalsign", medical);
  return {
    add: (Body) => save({ Body }),
    change: (VitalsignNum, Body, etag) => save({ Body: { ...Body, VitalsignNum } }, { etag }),
    remove: (VitalsignNum, etag) => remove({ Path: { VitalsignNum } }, { etag }),
  };
}

export function useAssessments(medical: Medical): Saver<Body<"createEhrMeasureEvent">, Body<"updateEhrMeasureEvent">> {
  const { save: add } = useOwnSave("createEhrMeasureEvent", medical);
  const { save: change } = useOwnSave("updateEhrMeasureEvent", medical);
  const { save: remove } = useOwnSave("deleteEhrMeasureEvent", medical);
  const at = (EhrMeasureEventNum: number) => ({ Path: { EhrMeasureEventNum } });
  return {
    add: (Body) => add({ Body }),
    change: (key, Body, etag) => change({ ...at(key), Body }, { etag }),
    remove: (key, etag) => remove(at(key), { etag }),
  };
}

export function useInterventions(medical: Medical): Saver<Body<"createIntervention">, Body<"updateIntervention">> {
  const { save: add } = useOwnSave("createIntervention", medical);
  const { save: change } = useOwnSave("updateIntervention", medical);
  const { save: remove } = useOwnSave("deleteIntervention", medical);
  const at = (InterventionNum: number) => ({ Path: { InterventionNum } });
  return {
    add: (Body) => add({ Body }),
    change: (key, Body, etag) => change({ ...at(key), Body }, { etag }),
    remove: (key, etag) => remove(at(key), { etag }),
  };
}

/** The patient's own fields of this page. */
export function useInfo(medical: Medical) {
  const { save, isSaving } = useOwnSave("saveMedicalHistory", medical);
  return {
    isSaving,
    save: (Body: Body<"saveMedicalHistory">) => save({ Path: { PatNum: medical.PatNum }, Body }),
  };
}
