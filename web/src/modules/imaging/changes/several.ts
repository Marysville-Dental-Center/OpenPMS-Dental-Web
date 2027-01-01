// SPDX-License-Identifier: AGPL-3.0-or-later
// Several items of the list at once: how Ctrl and Shift choose them, what the question says before they are deleted, and what came of it.
// After the Windows app's ImageSelector.xaml.cs (SelectWithModifier, GetSelectedMulti).
import { ApiError, currentSession } from "../../../api/client";
import type { Rights } from "../../../app/rights";
import { isInDoubt } from "../../../app/saving";
import type { ImageRow } from "../answers";
import { isSigned } from "./rights";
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

const isSignedOne = (whole: Whole) => imagesOf(whole).some(({ Document }) => isSigned(Document));

/** '"Smile" of 04/04/2026', and what goes along. */
export function lineOf(whole: Whole): string {
  const signed = isSignedOne(whole) ? "(signed)" : "";
  return [nameOfRow(whole.row), alongWords(whole), signed].filter(Boolean).join(" ");
}

/**
 * What came of several deletes, one after another. It ends at the first of which nobody knows whether it was done, at an answer that the others
 * would get too, and with the sign-in.
 */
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
  const began = currentSession();
  const rest = (from: number) => wholes.slice(from).map(({ row }) => row);
  for (const [at, whole] of wholes.entries()) {
    const number = whole.is === "image" ? (whole.row.DocNum ?? 0) : null;
    // It went with the other image of its pair.
    const saved = number !== null && along.has(number) ? ({ ok: true } as const) : await remove(whole);
    if (saved.ok) {
      came.gone.push(whole);
      onGone(whole);
      for (const { Pair } of imagesOf(whole)) if (Pair) along.add(Pair.DocNum);
    } else if (isInDoubt(saved.error)) {
      return { ...came, inDoubt: whole.row, notBegun: rest(at + 1) };
    } else came.stays.push({ row: whole.row, why: refusedWords(saved.error, "deleted") });
    // Never in the name of somebody else, who may have signed in meanwhile.
    if ((!saved.ok && isOfAll(saved.error, whole)) || currentSession() !== began)
      return { ...came, notBegun: rest(at + 1) };
  }
  return came;
}

/** The sign-in has ended, a right is missing, too many at once, or the server is away or has a fault. */
function isOfAll(error: unknown, whole: Whole): boolean {
  if (!(error instanceof ApiError) || error.status >= 500) return true;
  return error.status === 403 ? !isOfOne(error, whole) : [0, 401, 429].includes(error.status);
}

/** The right to delete can end at a date, and a signed image needs another one besides. Without either of them the others are refused too. */
function isOfOne({ code, problem: { DateLimit, Permissions } }: ApiError, whole: Whole): boolean {
  if (DateLimit || code === "date_limit") return true;
  return Permissions ? Permissions.includes("SignedImageEdit") : code === "not_granted" && isSignedOne(whole);
}
