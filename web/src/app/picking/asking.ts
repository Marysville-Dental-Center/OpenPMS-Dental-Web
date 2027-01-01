// SPDX-License-Identifier: AGPL-3.0-or-later
// What the API wants to know before it enters anything. It names everything that lacks at once, with the entries it has made; they are filled in
// here and go back with the same picks. Questions about a better code and refusals come after that, one at a time, each about one entry.
import { ApiError } from "../../api/client";
import { namedBeside } from "../recordNames";
import type { Common, Entry, Lacking, Picked, PickProblem } from "./server";

/** What one entry needs from the person. */
export interface Card {
  /** What lacks, by its place in the entry. */
  lacks: readonly Lacking[];
  /** Another code fits better. `answer` null: not answered yet. */
  code: { CodeNum: number | null; text: string; answer: "Yes" | "No" | null } | null;
  /** Why it can't be entered as it is. */
  refusal: string | null;
}

export interface Asking {
  picks: readonly Picked[];
  common: Common;
  /** In the order in which they go back. One that is left out isn't here any more. */
  entries: readonly Entry[];
  /** One for each entry. */
  cards: readonly Card[];
}

/** A procedure that was entered, as the API answers it. */
export interface New {
  ProcNum?: number;
  CodeNum?: number | null;
  ToothNum?: string;
}

/** What came of a request. */
export type Entered =
  /** `codes`: of what was entered as completed. */
  /** `codes`: of what was completed. `planned` and `completed`: the procedures, where the page does something with them. */
  | { kind: "entered"; codes: readonly string[]; planned?: readonly New[]; completed?: readonly New[] }
  /** Something has to be answered first. */
  | { kind: "asked"; asking: Asking }
  | { kind: "not" };

const plainCard: Card = { lacks: [], code: null, refusal: null };

/** From the refusal of the API. Null when it is none that is answered here. */
export function askingOf(
  error: unknown,
  { picks, common, before }: { picks: readonly Picked[]; common: Common; before?: Asking | undefined },
): Asking | null {
  if (!(error instanceof ApiError) || error.status !== 409) return null;
  const problem = error.problem as PickProblem;
  const entries = problem.Entries;
  if (!entries?.length) return null;
  const isQuestion = problem.code === "question" && problem.question?.code === "auto_code";
  const isIncomplete = problem.code === "entries_incomplete" && (problem.Lacking?.length ?? 0) > 0;
  const about = problem.Entry;
  if (!isIncomplete && typeof about !== "number") return null;
  // The entries come back as they were sent, so what was answered before still stands beside them.
  const kept = (at: number): Card =>
    before?.entries.length === entries.length ? { ...(before.cards[at] ?? plainCard), refusal: null } : plainCard;
  const cards = entries.map((_, at): Card => {
    const card = kept(at);
    if (isIncomplete) {
      const lacks = (problem.Lacking ?? []).filter((one) => one.Entry === at);
      return lacks.length > 0 ? { ...card, lacks } : card;
    }
    if (at !== about) return card;
    return isQuestion
      ? {
          ...card,
          code: { CodeNum: problem.CodeNum ?? null, text: namedBeside(problem, problem.question?.text), answer: null },
        }
      : { ...card, refusal: namedBeside(problem, problem.detail ?? problem.title) };
  });
  const suggested = (entry: Entry, at: number): Entry => {
    const filling = (cards[at]?.lacks ?? []).filter((one) => one.Suggested && !entry[one.Member]);
    return { ...entry, ...Object.fromEntries(filling.map((one) => [one.Member, one.Suggested])) };
  };
  return { picks, common, entries: entries.map(suggested), cards };
}

const changed = (asking: Asking, at: number, entry: Partial<Entry>, card: Partial<Card> = {}): Asking => ({
  ...asking,
  entries: asking.entries.map((one, place) => (place === at ? { ...one, ...entry } : one)),
  cards: asking.cards.map((one, place) => (place === at ? { ...one, refusal: null, ...card } : one)),
});

/** Something that lacked is there: a tooth, surfaces, an area, the teeth of a range. Empty takes it away again. */
export const filled = (
  asking: Asking,
  at: number,
  member: Lacking["Member"],
  value: string,
  isLingualClassV?: boolean,
): Asking =>
  changed(asking, at, { [member]: value, ...(isLingualClassV !== undefined && { IsLingualClassV: isLingualClassV }) });

/** What was changed of it in Edit Procedure. For another code or place the question of a better code is open again: the API asks it anew. */
export function edited(asking: Asking, at: number, change: Partial<Entry>): Asking {
  const isOther = ["CodeNum", "ToothNum", "Surf", "ToothRange"].some((member) => member in change);
  return changed(
    asking,
    at,
    { ...change, ...(isOther && { AutoCode: undefined }) } as Partial<Entry>,
    isOther ? { code: null } : {},
  );
}

export function answered(asking: Asking, at: number, answer: "Yes" | "No"): Asking {
  const code = asking.cards[at]?.code;
  return code ? changed(asking, at, { AutoCode: answer }, { code: { ...code, answer } }) : asking;
}

/** It isn't entered. Without any the whole is over: null. */
export function leftOut(asking: Asking, at: number): Asking | null {
  const without = <T>(all: readonly T[]) => all.filter((_, place) => place !== at);
  const entries = without(asking.entries);
  return entries.length > 0 ? { ...asking, entries, cards: without(asking.cards) } : null;
}

/** Whether nothing is open at this entry. A refusal stays until something is changed or it is left out. */
export const isDone = ({ entries, cards }: Asking, at: number): boolean => {
  const [entry, card] = [entries[at], cards[at]];
  if (!entry || !card || card.refusal) return false;
  return card.lacks.every(({ Member }) => Boolean(entry[Member])) && card.code?.answer !== null;
};

export const countOpen = (asking: Asking): number => asking.entries.filter((_, at) => !isDone(asking, at)).length;

/** Whether an entry needed anything at all. */
export const isAsked = ({ lacks, code, refusal }: Card): boolean =>
  lacks.length > 0 || code !== null || refusal !== null;
