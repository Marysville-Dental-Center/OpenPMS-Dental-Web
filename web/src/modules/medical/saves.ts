// SPDX-License-Identifier: AGPL-3.0-or-later
// Every save of the page. What is on the screen comes back with each.
import { type QueryClient, useQueryClient } from "@tanstack/react-query";
import { ApiError } from "../../api/client";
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

type Info = Body<"saveMedicalHistory">;
/** Servers that don't know the members `…Old`, as 1.0.0: one save has told. */
const older = new WeakSet<QueryClient>();
/** Refused for these alone, and so nothing of it is stored. */
const knowsNoOld = (error: unknown): boolean => {
  const errors = error instanceof ApiError && error.status === 400 ? (error.problem.errors ?? []) : [];
  return errors.length > 0 && errors.every(({ field, code }) => /Old$/.test(field) && code === "not_allowed");
};
/** Somebody else has saved one of these fields since it was read. Nothing of the save is stored. */
export const isChangedElsewhere = (error: unknown): boolean =>
  error instanceof ApiError && error.status === 409 && error.code === "changed_elsewhere";

/** The patient's own fields of this page. */
export function useInfo(medical: Medical) {
  const memory = useQueryClient();
  const { save, isSaving } = useOwnSave("saveMedicalHistory", medical);
  const send = (Body: Info) => save({ Path: { PatNum: medical.PatNum }, Body });
  return {
    isSaving,
    save: send,
    /**
     * With what was read before: the server compares, and stores nothing when somebody else was faster. `null`: it doesn't know that, and nothing
     * was sent or stored. Then the page compares by itself. The members `…Old` go into the types when the specification has them.
     */
    saveOver: async (Body: Info, was: Info): Promise<AnySaved | null> => {
      if (older.has(memory)) return null;
      const before = Object.keys(Body).map((field) => [`${field}Old`, was[field as keyof Info] ?? null]);
      const saved = await send({ ...Body, ...Object.fromEntries(before) });
      if (saved.ok || !knowsNoOld(saved.error)) return saved;
      older.add(memory);
      return null;
    },
  };
}
