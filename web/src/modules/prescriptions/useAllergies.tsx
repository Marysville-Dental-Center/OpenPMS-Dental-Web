// SPDX-License-Identifier: AGPL-3.0-or-later
// The patient's allergies for whoever prescribes or prints, and the question when a drug has the name of one. It is asked once for the same drug and the
// same allergies, as long as one is at it.
import { useMemo, useRef } from "react";
import { ApiError } from "../../api/client";
import type { Schemas } from "../../api/types";
import { useApi } from "../../app/data";
import { prefOf, useLists } from "../../app/lists";
import { hasFeature } from "../../app/picking/server";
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
  /** The allergies that these words are about, by number. */
  matched: (drug: Drug, of?: History | null) => number[];
  /** Whether the server asks about allergies as well, and takes what was seen here. An earlier one refuses both. Waits until that is known. */
  isAskedThere: () => Promise<boolean>;
  /** A person has read these and gone on: they are not asked about again. */
  accept: (words: readonly string[]) => void;
  /** Before these go on paper, all or none: for each the numbers of its allergies that were read, or null for No. Throws why nobody can know. */
  mayPrint: (drugs: readonly Drug[]) => Promise<readonly (readonly number[])[] | null>;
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

  const server = useApi("getCapabilities", {});
  const isAskedThere = async () => {
    const known = server.data ?? (await server.refetch({ cancelRefetch: false })).data;
    return hasFeature(known?.data.Parts ?? [], "/rxpats", "AllergyAsked");
  };

  const matches = (drug: Drug, of: History | null) =>
    of ? matchesOf(drug, allergiesOf(of, medications, none), medications) : [];
  const wordsFor = (drug: Drug, of: History | null = history) => matchWords(drug.name, matches(drug, of));
  const matched = (drug: Drug, of: History | null = history) =>
    matches(drug, of).flatMap(({ allergy }) => allergy.AllergyNum || []);
  const accept = (words: readonly string[]) => {
    for (const one of words) accepted.current.add(one);
  };
  const read = async (): Promise<Read> => {
    const now = await refetch();
    if (now.error instanceof ApiError && now.error.status === 403) return { history: null };
    if (now.error || !now.data || !lists) return { trouble: "The patient's allergies couldn't be read." };
    return { history: now.data.data };
  };
  const mayPrint = async (drugs: readonly Drug[]): Promise<readonly (readonly number[])[] | null> => {
    const now = await read();
    if ("trouble" in now) throw new NotRead(`${now.trouble} Try it again.`);
    const all = now.history ? new Set(drugs.map((one) => wordsFor(one, now.history)).filter(Boolean)) : [notAllowed];
    const found = [...all].filter((one) => !accepted.current.has(one));
    const numbers = drugs.map((one) => matched(one, now.history));
    if (found.length === 0) return numbers;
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
    if (!isYes) return null;
    accept(found);
    return numbers;
  };
  return {
    ...{ history, error: error ?? listError, read, wordsFor, matched, isAskedThere, accept, mayPrint },
    allergies: history && lists ? allergiesOf(history, medications, none) : null,
    retry: () => {
      void refetch();
      if (listError) readLists();
    },
  };
}

/** Nobody knows what the patient is allergic to, so nothing is printed. */
export class NotRead extends Error {}
