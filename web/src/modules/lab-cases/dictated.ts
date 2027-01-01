// SPDX-License-Identifier: AGPL-3.0-or-later
// What was dictated of an order for the laboratory: its words for the instructions, and the day on which it is due, when one can be made of it.
import type { Schemas } from "../../api/types";
import { lineOf, type Sentence } from "../../app/dictation/draft";
import { plain } from "../../app/dictation/jobs";
import { type Day, readDate } from "../../ui/dates";

type Draft = Schemas["SpeechDraftLabSlip"];

export interface Order {
  /** Each on a line of its own, as the Windows app writes them. */
  instructions: string;
  /** What there is to check about all of it, and the words that it rests on. */
  rests: Sentence;
  /** As it was said; "" for nothing. */
  dueSaid: string;
  /** Null when no day can be made of it for sure: then a person enters it. */
  due: Day | null;
  hasPassed: boolean;
}

const clean = (text: string | null): string => plain(text).trim();

export function orderOf(draft: Draft, today: Day): Order {
  const lines = [
    ["Restoration", clean(draft.Restoration)],
    ["Teeth", draft.Teeth.map(clean).filter(Boolean).join(", ")],
    ["Material", clean(draft.Material)],
    ["Shade", clean(draft.Shade)],
  ].flatMap(([name, text]) => (text ? [`${name}: ${text}`] : []));
  const instructions = [...lines, clean(draft.Instructions)].filter(Boolean).join("\n");
  const dueSaid = clean(draft.DueDate);
  // "Next Friday" can be one of two, so nobody guesses.
  const day = dueSaid ? readDate(dueSaid, today).value : null;
  const hasPassed = day !== null && day < today;
  return {
    instructions,
    rests: lineOf({ ...draft, Text: instructions }),
    dueSaid,
    due: hasPassed ? null : day,
    hasPassed,
  };
}

/** What the laboratory reads already stays, and the dictated words come below it. */
export const below = (before: string, words: string): string =>
  [before.trimEnd(), words.trim()].filter(Boolean).join("\n");
