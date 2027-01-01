// SPDX-License-Identifier: AGPL-3.0-or-later
// Everything the page shows of a patient, for the page and for the panels beside it.
import { useMemo, useSyncExternalStore } from "react";
import { ApiError } from "../../api/client";
import type { Operations } from "../../api/types";
import { useApi } from "../../app/data";
import { isPrefOn, useLists } from "../../app/lists";
import { useOpening } from "../../app/opening";
import { troubleOf } from "../../app/problems";
import { permissionName } from "../../app/rights";
import type { Screen } from "../../app/saving";
import { type History, listNames, type MedicalLists, type Names, namesOf } from "./history";

export interface Medical {
  PatNum: number;
  /** Nothing of another patient, and nothing before everything is there. */
  history: History | undefined;
  lists: MedicalLists | undefined;
  names: Names | undefined;
  /** What shall come back with a save. */
  screens: readonly Screen[];
  error: unknown;
  retry: () => void;
  /** As it is now, for when a save was refused or nobody knows. */
  readAgain: () => Promise<History | undefined>;
}

/** Saves of the page and of the panel beside it that are under way: both show the same answer. */
let running = 0;
const watchers = new Set<() => void>();
const watch = (tell: () => void) => {
  watchers.add(tell);
  return () => void watchers.delete(tell);
};
const count = (by: 1 | -1) => {
  running += by;
  for (const tell of watchers) tell();
};
/**
 * Around each save. The history comes back with it, but the changes that it made are told before that: nothing is read because of them. What a
 * colleague did meanwhile, and isn't in the answer, is read when the save is over.
 */
export async function during<T>(save: () => Promise<T>): Promise<T> {
  count(1);
  try {
    return await save();
  } finally {
    count(-1);
  }
}

function useHistory(PatNum: number, isOn: boolean, isBeside: boolean): Medical {
  const { lists, error, refetch: readLists } = useLists(...listNames);
  const inputs = useMemo<Omit<Operations["getMedicalHistory"], "Answer">>(
    () => ({
      Path: { PatNum },
      ...(lists && isPrefOn(lists.Prefs, "ShowFeatureEhr") && { Query: { Parts: ["FamilyHealth", "Tobacco"] } }),
    }),
    [PatNum, lists],
  );
  const isSaving = useSyncExternalStore(watch, () => running > 0);
  const answer = useApi("getMedicalHistory", inputs, {
    isOn: isOn && lists !== undefined && !isSaving,
    ...(isBeside ? { isReread: true } : { opens: PatNum }),
  });
  const names = useMemo(() => lists && namesOf(lists), [lists]);
  const screens = useMemo<readonly Screen[]>(() => [{ name: "getMedicalHistory", inputs }], [inputs]);
  return {
    PatNum,
    history: answer.data?.data,
    lists,
    names,
    screens,
    error: answer.error ?? error,
    retry: () => {
      if (error) readLists();
      else void answer.refetch();
    },
    readAgain: async () => (await answer.refetch()).data?.data,
  };
}

/** For the page. To enter it is to open the patient's chart, and then the medical history. */
export function useMedical(PatNum: number): Medical {
  const opening = useOpening(PatNum);
  const medical = useHistory(PatNum, opening.isOpen, false);
  if (opening.isOpen) return medical;
  return { ...medical, history: undefined, error: opening.error, retry: opening.retry };
}

/** For a panel beside the page, which has read everything already. */
export const useMedicalBeside = (PatNum: number): Medical => useHistory(PatNum, true, true);

export interface Refusal {
  title: string;
  text: string;
  request: string | undefined;
  /** What was read before may not be seen any more. */
  isFinal: boolean;
}
export function refusalOf(error: unknown): Refusal {
  const { title, text, request } = troubleOf(error);
  const { status = 0, code = "" } = error instanceof ApiError ? error : {};
  const refusal = { title, text, request, isFinal: status === 403 || status === 404 };
  if (code === "patient_archived")
    return {
      ...refusal,
      title: "This patient is archived",
      text: `You need the permission "${permissionName("ArchivedPatientSelect")}".`,
    };
  if (status === 404)
    return { ...refusal, title: "There is no such patient", text: "The number in the address may be wrong." };
  return refusal;
}
