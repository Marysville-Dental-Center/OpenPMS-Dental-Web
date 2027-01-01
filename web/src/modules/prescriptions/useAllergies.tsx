// SPDX-License-Identifier: AGPL-3.0-or-later
// The patient's allergies for whoever prescribes or prints, and the question when a drug has the name of one. It is asked once for the same drug and the
// same allergies, as long as one is at it.
import { useMemo, useRef } from "react";
import { ApiError } from "../../api/client";
import type { Schemas } from "../../api/types";
import { useApi } from "../../app/data";
import { prefOf, useLists } from "../../app/lists";
import { useAsk } from "../../ui/Dialog";
import { type Allergies, allergiesOf, byNumber, type Drug, matchesOf, matchWords, printQuestion } from "./allergies";

type History = Schemas["ChartModuleHealthHistory"];
/** As they are at this moment. `null`: this user may not see them. */
export type Read = { history: History | null } | { trouble: string };
export const notAllowed = "You aren't allowed to see this patient's allergies.";

export interface Checking {
  history: History | null;
  allergies: Allergies | null;
  error: unknown;
  retry: () => void;
  read: () => Promise<Read>;
  /** What is to be said about this drug, with `of` or else with what is known now. */
  wordsFor: (drug: Drug, of?: History | null) => string;
  /** A person has read these and gone on: they are not asked about again. */
  accept: (words: readonly string[]) => void;
  /** Before these go on paper, all or none. Throws why nobody can know. */
  mayPrint: (drugs: readonly Drug[]) => Promise<boolean>;
}

export function useAllergies(PatNum: number, isOn = true): Checking {
  const ask = useAsk();
  const { lists, error: listError, refetch: readLists } = useLists("Medications", "Prefs");
  // As the patient's header reads it, which has it already.
  const { data, error, refetch } = useApi(
    "getChartHealthHistory",
    { Path: { PatNum } },
    { isOn, old: { types: ["patient.*", "patientnote.*", "allergy.*", "allergydef.*"], PatNum } },
  );
  const medications = useMemo(() => byNumber(lists?.Medications ?? []), [lists]);
  const none = Number(lists && prefOf(lists.Prefs, "AllergiesIndicateNone")) || 0;
  const accepted = useRef(new Set<string>());
  const history = data?.data ?? null;

  const wordsFor = (drug: Drug, of: History | null = history) =>
    of ? matchWords(drug.name, matchesOf(drug, allergiesOf(of, medications, none), medications)) : "";
  const accept = (words: readonly string[]) => {
    for (const one of words) accepted.current.add(one);
  };
  const read = async (): Promise<Read> => {
    const now = await refetch();
    if (now.error instanceof ApiError && now.error.status === 403) return { history: null };
    if (now.error || !now.data || !lists) return { trouble: "The patient's allergies couldn't be read." };
    return { history: now.data.data };
  };
  const mayPrint = async (drugs: readonly Drug[]): Promise<boolean> => {
    const now = await read();
    if ("trouble" in now) throw new NotRead(`${now.trouble} Try it again.`);
    const all = now.history ? new Set(drugs.map((one) => wordsFor(one, now.history)).filter(Boolean)) : [notAllowed];
    const found = [...all].filter((one) => !accepted.current.has(one));
    if (found.length === 0) return true;
    const isOne = drugs.length === 1;
    const paragraphs = now.history
      ? printQuestion(found, drugs.length)
      : [`${notAllowed} Ask about them before you print.`];
    const isYes = await ask({
      title: "Allergy",
      text: paragraphs.map((text) => <p key={text}>{text}</p>),
      yes: !now.history ? "Print anyway" : isOne ? "Prescribe it anyway" : "Print all anyway",
      no: "No",
      isCareful: true,
    });
    if (isYes) accept(found);
    return isYes;
  };
  return {
    ...{ history, error: error ?? listError, read, wordsFor, accept, mayPrint },
    allergies: history && lists ? allergiesOf(history, medications, none) : null,
    retry: () => {
      void refetch();
      if (listError) readLists();
    },
  };
}

/** Nobody knows what the patient is allergic to, so nothing is printed. */
export class NotRead extends Error {}
