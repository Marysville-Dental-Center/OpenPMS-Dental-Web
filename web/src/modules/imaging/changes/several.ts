// SPDX-License-Identifier: AGPL-3.0-or-later
// Several items of the list at once: how Ctrl and Shift choose them, what the question says before they are deleted, and what came of it.
// After the Windows app's ImageSelector.xaml.cs (SelectWithModifier, GetSelectedMulti).
import type { Rights } from "../../../app/rights";
import { isInDoubt } from "../../../app/saving";
import type { ImageRow } from "../answers";
import { alongWords, imagesOf, nameOfRow, refusedWords, type Whole, whyNotGone } from "./whole";

/** One of them shows, and is the one that a plain click chooses. */
export interface Several {
  /** `keyOf` the one that shows. */
  shown: string;
  others: ReadonlySet<string>;
  /** Where a range begins: the last that was chosen without Shift. */
  from: string;
}
export const only = (shown: string): Several => ({ shown, others: new Set(), from: shown });

/** `add` adds an item or takes it away again, `range` takes all up to it. `inList`: the items of the open categories, in the list's order. */
export function choosing(now: Several | null, key: string, how: "add" | "range", inList: readonly string[]): Several {
  if (!now) return only(key);
  const { shown, others, from } = now;
  if (how === "range") {
    const to = inList.indexOf(key);
    const start = inList.includes(from) ? inList.indexOf(from) : to;
    const range = inList.slice(Math.min(start, to), Math.max(start, to) + 1);
    return { shown: key, others: new Set(range.filter((one) => one !== key)), from };
  }
  const next = new Set(others);
  if (key === shown) {
    // The last that is left stays. Otherwise the one that was added last shows in its place.
    const last = [...others].at(-1);
    if (last === undefined) return now;
    next.delete(last);
    return { shown: last, others: next, from: from === key ? last : from };
  }
  if (next.delete(key)) return { ...now, others: next };
  next.add(shown);
  return { shown: key, others: next, from: key };
}

// ---- Delete ----------------------------------------------------------------------------------------------------------------------------

export interface Stays {
  row: ImageRow;
  why: string;
}

/** Which of them can go, as they are stored now. The other image of a pair goes with the first, so it is no delete of its own. */
export function sortOut(wholes: readonly Whole[], missing: Rights["missing"]): { going: Whole[]; stays: Stays[] } {
  const going: Whole[] = [];
  const stays: Stays[] = [];
  for (const whole of wholes) {
    const why = whyNotGone(whole, missing);
    if (why) stays.push({ row: whole.row, why });
    else going.push(whole);
  }
  return { going, stays };
}

/** '"Smile" of 04/04/2026', and what goes along. */
export function lineOf(whole: Whole): string {
  const signed = imagesOf(whole).some(({ Document }) => Document.Signature) ? "(signed)" : "";
  return [nameOfRow(whole.row), alongWords(whole), signed].filter(Boolean).join(" ");
}

/** What came of several deletes, one after another. It ends at the first of which nobody knows whether it was done. */
export interface Came {
  gone: Whole[];
  /** Refused, each for itself. */
  stays: Stays[];
  /** It may have been deleted. */
  inDoubt: ImageRow | null;
  /** Those after it, for which nothing was sent. */
  notBegun: ImageRow[];
}

export async function oneByOne(
  wholes: readonly Whole[],
  remove: (whole: Whole) => Promise<{ ok: true } | { ok: false; error: unknown }>,
  /** At once after each, so that the page doesn't ask for it any more. */
  onGone: (whole: Whole) => void = () => {},
): Promise<Came> {
  const came: Came = { gone: [], stays: [], inDoubt: null, notBegun: [] };
  const along = new Set<number>();
  for (const [at, whole] of wholes.entries()) {
    const number = whole.is === "image" ? (whole.row.DocNum ?? 0) : null;
    // It went with the other image of its pair.
    const saved = number !== null && along.has(number) ? ({ ok: true } as const) : await remove(whole);
    if (saved.ok) {
      came.gone.push(whole);
      onGone(whole);
      for (const { Pair } of imagesOf(whole)) if (Pair) along.add(Pair.DocNum);
    } else if (isInDoubt(saved.error)) {
      return { ...came, inDoubt: whole.row, notBegun: wholes.slice(at + 1).map(({ row }) => row) };
    } else came.stays.push({ row: whole.row, why: refusedWords(saved.error, "deleted") });
  }
  return came;
}
