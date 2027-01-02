// SPDX-License-Identifier: AGPL-3.0-or-later
// Words that the program shows or prints, and what they are in another language (FormTranslation.cs).
import type { Schemas } from "../../../api/types";

export type Word = Required<Schemas["Language"]>;
export type Translation = Required<Schemas["LanguageForeign"]>;
export interface Line {
  word: Word;
  own: Translation | undefined;
  /** In the same language of another country: "es-MX" beside "es-US". */
  other: Translation | undefined;
}

const keyOf = ({ ClassType, English }: { ClassType: string; English: string }) => `${ClassType}\n${English}`;
const languageOf = (culture: string) => culture.split("-", 1)[0];

/** The windows of the Windows app: their words aren't shown here. */
export const isOfWindow = (category: string): boolean =>
  /^(Form|Frm|Control|Contr|Uc|UC|Menu|Main|enum|Enum|ODGrid|Grid|Table|TB)/.test(category);

export const categoriesOf = (words: readonly Word[], withWindows: boolean): readonly string[] =>
  [...new Set(words.map(({ ClassType }) => ClassType))]
    .filter((one) => withWindows || !isOfWindow(one))
    .sort((one, other) => one.localeCompare(other, "en-US"));

export function linesOf(
  words: readonly Word[],
  translations: readonly Translation[],
  category: string,
  culture: string,
): readonly Line[] {
  const ofWord = new Map<string, Translation[]>();
  for (const one of translations) ofWord.set(keyOf(one), [...(ofWord.get(keyOf(one)) ?? []), one]);
  return words
    .filter(({ ClassType }) => ClassType === category)
    .map((word) => {
      const all = ofWord.get(keyOf(word)) ?? [];
      return {
        word,
        own: all.find(({ Culture }) => Culture === culture),
        other: all.find(({ Culture }) => Culture !== culture && languageOf(Culture) === languageOf(culture)),
      };
    })
    .toSorted((one, other) => one.word.English.localeCompare(other.word.English, "en-US"));
}

/** Words of a category that aren't translated into this language, in any country's form of it (FormTranslation.butDeleteUnused_Click). */
export const unusedOf = (
  words: readonly Word[],
  translations: readonly Translation[],
  category: string,
  culture: string,
): readonly Word[] =>
  linesOf(words, translations, category, culture).flatMap(({ word, own, other }) => (own || other ? [] : [word]));

/** How many of these words have a translation all the same, and into which languages. */
export function elsewhere(some: readonly Word[], translations: readonly Translation[]) {
  const keys = new Set(some.map(keyOf));
  const theirs = translations.filter((one) => keys.has(keyOf(one)));
  return {
    count: new Set(theirs.map(keyOf)).size,
    cultures: [...new Set(theirs.map(({ Culture }) => Culture))].sort(),
  };
}

/** The language into which most was translated, which is the one that the practice works on. */
export function usualCulture(translations: readonly Translation[], without: string): string {
  const counts = new Map<string, number>();
  for (const { Culture } of translations) counts.set(Culture, (counts.get(Culture) ?? 0) + 1);
  return [...counts].sort(([, one], [, other]) => other - one)[0]?.[0] ?? without;
}
