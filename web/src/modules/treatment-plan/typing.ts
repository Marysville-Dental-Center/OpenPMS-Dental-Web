// SPDX-License-Identifier: AGPL-3.0-or-later
// The teeth of a row in Add Procs as they are typed: one, a list or a range. Which procedures come of a row, and what it lacks, the API says.
import type { Numbering } from "../../ui/tooth-chart/teeth";
import { toothShown } from "./teeth";

/** As they are stored, in the order in which they stand in the mouth: the adult teeth, then the primary ones. */
const stored: readonly string[] = [...Array.from({ length: 32 }, (_, at) => String(at + 1)), ..."ABCDEFGHIJKLMNOPQRST"];
const adults = 32;

export type TypedTeeth = { teeth: readonly string[]; fault: null } | { teeth: null; fault: string };

/** `3`, `3,5` or `3 5`, `3-5`, `A-C`, in the numbers that the practice uses. Each tooth once, in the order in which they were typed. */
export function readTeeth(text: string, numbering: Numbering): TypedTeeth {
  const find = (typed: string) => stored.findIndex((tooth) => toothShown(tooth, numbering).toUpperCase() === typed);
  const teeth: string[] = [];
  // In Haderup's numbers the hyphen belongs to a tooth, so there a space beside it parts two of them.
  const words = (numbering === "haderup" ? text : text.replace(/\s*-\s*/g, "-"))
    .toUpperCase()
    .split(/[\s,;]+/)
    .filter(Boolean);
  for (const word of words) {
    const [from = -1, to = from, more] = (find(word) >= 0 ? [word] : word.split("-")).map(find);
    // A range goes through one set of teeth: from 30 to C is none.
    if (from < 0 || to < 0 || more !== undefined || from > to || from < adults !== to < adults)
      return { teeth: null, fault: `${word} is no tooth, and no range of teeth.` };
    teeth.push(...stored.slice(from, to + 1));
  }
  return { teeth: [...new Set(teeth)], fault: null };
}
