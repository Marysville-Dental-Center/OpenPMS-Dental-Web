// SPDX-License-Identifier: AGPL-3.0-or-later
// What a machine heard of a patient's allergies, medications and problems, made into lines to read beside the chart. Nothing here decides anything:
// a name counts as an entry of the practice's list only when it was said just so, a like-sounding one is never taken for the same, and what was
// said with a no, as over, or of somebody else is no line to enter.
import type { Schemas } from "../../api/types";
import { lineOf, type Mark, type Quote } from "../../app/dictation/draft";
import { plain } from "../../app/dictation/jobs";

type Draft = Schemas["SpeechDraftMedHistory"];
export type Kind = Draft["Flags"][number]["Kind"];
export const kinds = ["Allergy", "Medication", "Condition"] as const satisfies readonly Kind[];

/** An entry of the practice's list. */
export interface Listed {
  value: number;
  /** Whole, as the list has it. */
  text: string;
  isHidden?: boolean;
}
/** An entry of the patient's chart. */
export interface InChart {
  /** In the practice's list. Null for one that has a name only. */
  number: number | null;
  /** As it is shown, whole: "Brand (generic)", "Other (made-up nuts)". */
  name: string;
  /** Under which it can be said, where that is less than what is shown. */
  called?: string;
  isActive: boolean;
}
export type ByKind<T> = Readonly<Record<Kind, readonly T[]>>;

export interface Line {
  key: string;
  kind: Kind;
  /** What the draft says, whole: with the dose, the directions, the reaction. */
  text: string;
  mark: Mark | null;
  quotes: readonly Quote[];
  question: string;
  /** "isNot": with a no, or as something that was. "ofAnother": of the family. Neither is ever entered from here. */
  said: "is" | "isNot" | "ofAnother";
  /** The entry of the list whose whole name was said. Null: a person looks for it. */
  number: number | null;
}

// ---- Words -----------------------------------------------------------------------------------------------------------------------------

/** For comparing only: small letters, and one space between words. "2.5" and "co-codamol" stay whole: a part of them is something else. */
const norm = (text: string): string =>
  text
    .toLowerCase()
    .replaceAll("’", "'")
    .replace(/[^\p{L}\p{N}'./-]+|(?<![\p{L}\p{N}])[./-]+|[./-]+(?![\p{L}\p{N}])/gu, " ")
    .replace(/ +/g, " ")
    .trim();
export const isSameName = (one: string, other: string): boolean => norm(one) !== "" && norm(one) === norm(other);

const noWords =
  /\b(no|not|none|never|denies|denied|deny|negative|isn't|doesn't|don't|didn't|hasn't|haven't|aren't|wasn't|weren't|nka|nkda|stop|stops|stopped|quit|discontinued|ended|finished|former|formerly|previously|no longer|used to|past|resolved|off|outgrew|outgrown|ruled out)\b/;
/** "No known drug allergies", "takes no medications", "NKDA": of none at all, and not of one by its name ("denies any allergy to latex"). */
const general =
  /\b(nka|nkda|(no|not any|denies( having)?( any)?|without( any)?)( (other|known|current|drug|food|daily|regular|medical|medication|medicine|active|chronic))* (allerg\w*|medic\w*|meds|drugs|pills|problems?|conditions?|illness\w*|diseases?))\b(?! (to|against|for|but|except)\b)/;
const others =
  /\b(mother|father|mom|mum|dad|parents?|sisters?|brothers?|siblings?|sons?|daughters?|children|kids|grand\w+|aunts?|uncles?|cousins?|wife|husband|spouse|partner|family|relatives?)('s)?\b/;

/** Behind a name these make another drug of it: "Tylenol PM", "Tylenol with codeine"; but not "with food". */
const goesOn =
  /^(plus|pm|dm|hct|hctz|xr|er|sr|cr|la|xl|xt|compound|with (?!(an?|the|her|his|each|every|food|water|milk|meals?|breakfast|lunch|dinner|supper|rash|hives|swelling)\b))\b/;

/** The names of the list that were said, each as whole words; of "Tylenol" and "Tylenol with codeine" only the longer one. */
export function namesIn(text: string, listed: readonly Listed[]): readonly Listed[] {
  let rest = ` ${norm(text)} `;
  const found: { one: Listed; at: number }[] = [];
  const longest = listed
    .filter(({ text: name, isHidden }) => !isHidden && norm(name).length > 2 && norm(name) !== "other")
    .toSorted((one, other) => norm(other.text).length - norm(one.text).length);
  for (const one of longest) {
    const name = ` ${norm(one.text)} `;
    let at = rest.indexOf(name);
    while (at >= 0 && goesOn.test(rest.slice(at + name.length))) at = rest.indexOf(name, at + 1);
    if (at < 0) continue;
    found.push({ one, at });
    // As long as before, so that the places stay right, and no part of it is found again.
    rest = rest.replaceAll(name, ` ${"#".repeat(name.length - 2)} `);
  }
  return found.toSorted((one, other) => one.at - other.at).map(({ one }) => one);
}

// ---- The lines -------------------------------------------------------------------------------------------------------------------------

export function linesOf({ Flags }: Pick<Draft, "Flags">, listed: ByKind<Listed>): readonly Line[] {
  return Flags.flatMap((flag, at): Line[] => {
    const { text, mark, quotes } = lineOf(flag);
    if (!text) return [];
    const words = norm(text);
    const said = noWords.test(words) || general.test(words) ? "isNot" : others.test(words) ? "ofAnother" : "is";
    const line = { kind: flag.Kind, text, mark, quotes, question: plain(flag.Question).trim(), said } as const;
    const names = said === "is" ? namesIn(text, listed[flag.Kind]) : [];
    // "Allergic to penicillin and latex" are two, and each has all that was said beside it.
    if (names.length === 0) return [{ ...line, key: `${at}`, number: null }];
    return names.map(({ value }) => ({ ...line, key: `${at} ${value}`, number: value }));
  });
}

// ---- Beside the chart --------------------------------------------------------------------------------------------------------------------

const calledOf = ({ name, called }: InChart): string => called ?? name;
/** The chart has this one: by its number, or by the very same name. An active one comes first. */
export const inChart = (chosen: Listed, chart: readonly InChart[]): InChart | undefined =>
  chart
    .filter((one) => (one.number !== null && one.number === chosen.value) || isSameName(calledOf(one), chosen.text))
    .toSorted((one, other) => Number(other.isActive) - Number(one.isActive))[0];

/** What the chart has as active although it was said with a no. */
export function contradicted({ kind, text, said }: Line, chart: ByKind<InChart>): readonly InChart[] {
  if (said !== "isNot") return [];
  const active = chart[kind].filter((one) => one.isActive);
  const words = norm(text);
  if (general.test(words)) return active;
  return active.filter((one) => {
    const name = norm(calledOf(one));
    return name !== "" && ` ${words} `.includes(` ${name} `);
  });
}

/** In so many steps one word becomes the other. */
function steps(one: string, other: string): number {
  let row = Array.from({ length: other.length + 1 }, (_, at) => at);
  for (let i = 1; i <= one.length; i++) {
    const next = [i];
    for (let j = 1; j <= other.length; j++)
      next.push(
        Math.min((next[j - 1] ?? 0) + 1, (row[j] ?? 0) + 1, (row[j - 1] ?? 0) + (one[i - 1] === other[j - 1] ? 0 : 1)),
      );
    row = next;
  }
  return row[other.length] ?? 0;
}
/** Words that many names have, and that make none like another. */
const common = new Set(
  "takes taking daily twice times morning night evening allergic tablet tablets capsule capsules solution extended release sodium potassium chloride hydrochloride sulfate acid cream drops chronic disease disorder syndrome allergy".split(
    " ",
  ),
);
const longWords = (text: string) =>
  norm(text)
    .split(/[ /-]/)
    .filter((word) => word.length > 4 && !common.has(word));

/** Two names that one can take for each other, by ear or because they share a word, and that are not the same. */
export function isLike(one: string, other: string): boolean {
  if (norm(one) === norm(other)) return false;
  return longWords(one).some((a) =>
    longWords(other).some((b) => steps(a, b) <= Math.floor(Math.min(a.length, b.length) / 3)),
  );
}

/** What to look at before one ticks it: names that are like this one, in the chart and in the list. Each name whole. */
export function likeOnes(
  { kind, text }: Line,
  chosen: Listed | undefined,
  chart: ByKind<InChart>,
  listed: ByKind<Listed>,
): { inChart: readonly string[]; inList: readonly string[] } {
  const name = chosen?.text ?? text;
  const unique = (names: readonly string[]) => [...new Set(names)];
  return {
    inChart: unique(
      chart[kind].filter((one) => one.number !== (chosen?.value ?? 0) && isLike(name, one.name)).map((one) => one.name),
    ),
    // By ear a machine takes one for the other, so it says which others there are. Without a choice one looks for it anyway.
    inList: chosen
      ? unique(
          listed[kind].filter((one) => !one.isHidden && isLike(chosen.text, one.text)).map((one) => one.text),
        ).slice(0, 5)
      : [],
  };
}
