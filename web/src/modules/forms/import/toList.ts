// SPDX-License-Identifier: AGPL-3.0-or-later
// A name that the chart has as "Other", because the practice's list lacked it, comes into that list, and the patient's entry becomes it. The import
// would answer that the patient has it already, and the list would stay without it. So these are two saves of their own. When the second fails nothing
// is lost: the name is in the list, and the chart still has the patient's own words.
import { ApiError, ask } from "../../../api/client";
import { troubleOf } from "../../../app/problems";
import { useSave } from "../../../app/saving";
import { wentWrong } from "../fill/saves";
import { isSameName } from "./alike";
import type { Row } from "./rows";

export interface ToList {
  list: "Allergies" | "Problems";
  /** In the patient's words, as the chart has them. */
  name: string;
  /** The patient's entry. */
  entry: number;
  /** Once the name is in the list: then only the second is left to do. */
  made?: number;
}
export type Listed =
  | { is: "done" }
  /** Nobody knows of one of the two. The very same once more finds out. */
  | { is: "open"; left: ToList }
  /** It is in the list, and the entry is as it was. */
  | { is: "half"; left: ToList; why: string }
  | { is: "refused"; why: string };

export const toListOf = (rows: readonly Row[]): readonly ToList[] =>
  rows.flatMap(({ section, entry, unlisted }) =>
    unlisted?.toList && unlisted.inChart && entry && (section === "Allergies" || section === "Problems")
      ? [{ list: section, name: unlisted.inChart, entry }]
      : [],
  );

const wordsFor = (error: unknown): string => {
  const { title, text } = troubleOf(error);
  return [title, text].filter(Boolean).join(". ");
};
/** The entry as it is now: its kind, its words, and its version. */
async function entryNow({ list, entry }: ToList): Promise<{ definition: number; words: string; etag: string | null }> {
  if (list === "Allergies") {
    const { data, etag } = await ask("getAllergy", { Path: { AllergyNum: entry } });
    return { definition: data.AllergyDefNum ?? 0, words: data.Reaction ?? "", etag };
  }
  const { data, etag } = await ask("getDisease", { Path: { DiseaseNum: entry } });
  return { definition: data.DiseaseDefNum ?? 0, words: data.PatNote ?? "", etag };
}

export function useToList(): { toList: (one: ToList, wasLost: boolean) => Promise<Listed>; isSaving: boolean } {
  const allergy = useSave("createAllergyDef", { hasOwnRule: true });
  const problem = useSave("createDiseaseDef", { hasOwnRule: true });
  const ofAllergy = useSave("convertPatientAllergy", { hasOwnRule: true });
  const ofProblem = useSave("convertPatientProblem", { hasOwnRule: true });

  const makeIt = async ({ list, name }: ToList) => {
    if (list === "Allergies") {
      const answer = await allergy.save({ Body: { Description: name } });
      return answer.ok ? { ok: true as const, made: answer.data.AllergyDefNum ?? 0 } : answer;
    }
    const answer = await problem.save({ Body: { DiseaseName: name } });
    return answer.ok ? { ok: true as const, made: answer.data.DiseaseDefNum ?? 0 } : answer;
  };
  const toList = async (one: ToList, wasLost: boolean): Promise<Listed> => {
    let made = one.made;
    if (!made) {
      const answer = await makeIt(one);
      if (!answer.ok)
        return wentWrong(answer.error, wasLost) === "refused"
          ? { is: "refused", why: wordsFor(answer.error) }
          : { is: "open", left: one };
      made = answer.made;
    }
    const left = { ...one, made };
    try {
      const now = await entryNow(one);
      // An answer was lost, and it was done all the same.
      if (now.definition === made) return { is: "done" };
      if (!isSameName(now.words, one.name))
        return { is: "half", left, why: "Somebody has changed the entry in the chart meanwhile." };
      const how = { etag: now.etag };
      const answer =
        one.list === "Allergies"
          ? await ofAllergy.save({ Path: { AllergyNum: one.entry }, Body: { AllergyDefNum: made } }, how)
          : await ofProblem.save({ Path: { DiseaseNum: one.entry }, Body: { DiseaseDefNum: made } }, how);
      if (answer.ok) return { is: "done" };
      return wentWrong(answer.error, false) === "refused"
        ? { is: "half", left, why: wordsFor(answer.error) }
        : { is: "open", left };
    } catch (error) {
      // It was only looked at, so nothing is in doubt.
      const isGone = error instanceof ApiError && error.status === 404;
      return { is: "half", left, why: isGone ? "The entry isn't in the chart any more." : wordsFor(error) };
    }
  };
  return { toList, isSaving: [allergy, problem, ofAllergy, ofProblem].some((one) => one.isSaving) };
}
