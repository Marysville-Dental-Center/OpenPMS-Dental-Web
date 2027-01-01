// SPDX-License-Identifier: AGPL-3.0-or-later
// Names that are written almost alike, to say so before a second "Penicilin" stands on the chart. After NameLikeness.cs of the Windows app.

/** Whether what was typed names what the patient has: a patient types "latex" for "Latex". */
export const isSameName = (one: string | null | undefined, other: string | null | undefined): boolean =>
  (one ?? "").trim().toLowerCase() === (other ?? "").trim().toLowerCase();

/** A shorter word, or one with a digit in it, must be the same: "B6" and "B12" are no misspellings. */
const leastLetters = 5;
const lettersPerDifference = 3;
const mostDifferences = 3;
/** A shorter name is not looked for in longer ones. */
const leastLettersOfPart = 3;
/** More names than this at one row help nobody. */
const mostNames = 3;

const number = String.raw`(?<![\p{L}\d])\d+(?:[.,/-]\d+)*`;
const unit = String.raw`\s*(?:%|(?:mcg|mg|ug|g|kg|ml|l|units?|iu|meq|mmol)(?:\s*/\s*\d*\s*(?:ml|mg|mcg|g|l|hr?|day|dose))?(?![\p{L}\d]))`;
const strength = new RegExp(number + unit, "gu");
const strengthOrNumber = new RegExp(String.raw`${number}(?:${unit}|(?![\p{L}\d]))`, "gu");

/** Small letters without accents. */
const fold = (name: string) =>
  name
    .normalize("NFD")
    .replace(/\p{Mn}/gu, "")
    .normalize("NFC")
    .toLowerCase();
const wordsOf = (name: string) => fold(name).match(/[\p{L}\p{Nd}]+/gu) ?? [];

/** How many letters are more, less or other, or swapped with their neighbor. */
function differences(one: string, other: string): number {
  const rows = [Array.from({ length: other.length + 1 }, (_, at) => at)];
  for (let i = 1; i <= one.length; i++) {
    const row = [i];
    for (let j = 1; j <= other.length; j++) {
      const at = (up: number, left: number) => rows[i - up]?.[j - left] ?? 0;
      const isSame = one[i - 1] === other[j - 1];
      let least = Math.min(at(1, 0) + 1, (row[j - 1] ?? 0) + 1, at(1, 1) + (isSame ? 0 : 1));
      if (i > 1 && j > 1 && one[i - 1] === other[j - 2] && one[i - 2] === other[j - 1])
        least = Math.min(least, at(2, 2) + 1);
      row.push(least);
    }
    rows.push(row);
  }
  return rows[one.length]?.[other.length] ?? 0;
}

function isAlmostSameWord(one: string, other: string): boolean {
  if (one === other) return true;
  const length = Math.min(one.length, other.length);
  if (length < leastLetters || /\d/.test(one + other)) return false;
  const allowed = one[0] === other[0] ? Math.min(Math.floor(length / lettersPerDifference), mostDifferences) : 1;
  return Math.abs(one.length - other.length) <= allowed && differences(one, other) <= allowed;
}

/** Whether the words of the shorter name stand together in the longer one. "Other" is no name. */
function isPart(part: readonly string[], whole: readonly string[]): boolean {
  const letters = part.join("");
  if (part.length >= whole.length || letters.length < leastLettersOfPart || !/\p{L}/u.test(letters)) return false;
  if (letters === "other") return false;
  return whole.some((_, at) => at + part.length <= whole.length && part.every((word, i) => whole[at + i] === word));
}

/** False for the same name in any case: that one is known. The strength of a medication isn't part of its name. */
export function isAlmostSame(one: string, other: string, isMedication: boolean): boolean {
  if (!one.trim() || !other.trim() || isSameName(one, other)) return false;
  const letters = wordsOf(one).join("");
  if (letters && letters === wordsOf(other).join("")) return true;
  const plain = (name: string) => wordsOf(fold(name).replace(isMedication ? strengthOrNumber : strength, " "));
  const [words, others] = [plain(one), plain(other)];
  if (words.length === 0 || others.length === 0) return false;
  if (words.length !== others.length)
    return isAlmostSameWord(words.join(""), others.join("")) || isPart(words, others) || isPart(others, words);
  return words.every((word, at) => isAlmostSameWord(word, others[at] ?? ""));
}

/** The names of one kind: what the patient has, what was stopped, and what the practice's list has. */
export interface Names {
  active: readonly string[];
  stopped: readonly string[];
  listed: readonly string[];
  isMedication: boolean;
}

/** What to say of a name that is added. Nothing when there is nothing to point out. */
export function hintFor(name: string, { active, stopped, listed, isMedication }: Names): string {
  if (!name.trim()) return "";
  const isIn = (names: readonly string[], one: string) => names.some((other) => isSameName(one, other));
  const find = (names: readonly string[]) => {
    const near = names.filter((one) => isAlmostSame(name, one, isMedication)).map((one) => one.trim());
    return near
      .filter((one, at) => near.findIndex((other) => isSameName(one, other)) === at)
      .map((one) => ({ one, far: differences(fold(name), fold(one)) }))
      .sort((a, b) => a.far - b.far || a.one.localeCompare(b.one, "en-US"))
      .slice(0, mostNames)
      .map(({ one }) => `"${one}"`)
      .join(", ");
  };
  const has = find(active);
  const had = find(stopped.filter((one) => !isIn(active, one)));
  const inList = isIn(listed, name) ? "" : find(listed.filter((one) => !isIn(active, one) && !isIn(stopped, one)));
  return [
    isIn(stopped, name) && !isIn(active, name) && "The patient has it as inactive.",
    has && `Looks almost like ${has}, which the patient has.`,
    had && `Looks almost like ${had}, which the patient has as inactive.`,
    inList && `Looks almost like ${inList} in the list.`,
  ]
    .filter(Boolean)
    .join(" ");
}
