// SPDX-License-Identifier: AGPL-3.0-or-later
// A layout in several languages (comboLanguages of FormSheetDefEdit.cs). The usual fields have none. A further language begins as a copy of all of them, and then
// each is a field of its own.
import type { Draft, FieldDef, Item } from "./draft";
import { newKey } from "./places";

const languageOf = ({ Language }: FieldDef): string => Language ?? "";
export const fieldsIn = ({ items }: Draft, language: string): readonly Item[] =>
  items.filter(({ field }) => languageOf(field) === language);

/** More charts of a screening a language never has. */
const mostCharts = 2;
const copyOf = ({ SheetFieldDefNum: _, SheetDefNum: __, ...field }: FieldDef, Language: string): FieldDef => ({
  ...field,
  Language,
});

/** With a copy of all the usual fields. */
export function withLanguage(draft: Draft, language: string): Draft {
  let charts = 0;
  const copies = fieldsIn(draft, "").flatMap(({ field }) => {
    if (field.FieldType === "ScreenChart") charts += 1;
    return field.FieldType === "ScreenChart" && charts > mostCharts
      ? []
      : [{ key: newKey(), field: copyOf(field, language) }];
  });
  return { ...draft, items: [...draft.items, ...copies] };
}
/** What is new among the usual fields, in each of these languages too. */
export function alsoAdded(draft: Draft, keys: ReadonlySet<string>, languages: readonly string[]): Draft {
  const fresh = draft.items.filter(({ key }) => keys.has(key));
  return {
    ...draft,
    items: [
      ...draft.items,
      ...languages.flatMap((language) => fresh.map(({ field }) => ({ key: newKey(), field: copyOf(field, language) }))),
    ],
  };
}

const sameOf = (names: readonly (keyof FieldDef)[]) => (field: FieldDef) =>
  JSON.stringify(names.map((name) => field[name] ?? ""));
/** From the surest sign to the least: nothing was changed; the same value, moved; only the words are others. */
const signs = [
  sameOf(["FieldType", "FieldName", "FieldValue", "RadioButtonGroup", "RadioButtonValue", "XPos", "YPos"]),
  sameOf(["FieldType", "FieldName", "RadioButtonGroup", "RadioButtonValue", "XPos", "YPos"]),
  (field: FieldDef) =>
    field.FieldName ? sameOf(["FieldType", "FieldName", "RadioButtonGroup", "RadioButtonValue"])(field) : null,
];
/** Which usual field one of this language stands for, by their keys. Each stands for one at most. */
export function counterparts(draft: Draft, language: string): ReadonlyMap<string, string> {
  const pairs = new Map<string, string>();
  const taken = new Set<string>();
  for (const signOf of signs) {
    const usual = new Map<string, string[]>();
    for (const { key, field } of fieldsIn(draft, "")) {
      const sign = signOf(field);
      if (sign === null || taken.has(key)) continue;
      usual.set(sign, [...(usual.get(sign) ?? []), key]);
    }
    for (const { key, field } of fieldsIn(draft, language)) {
      const sign = signOf(field);
      if (sign === null || pairs.has(key)) continue;
      const found = usual.get(sign)?.shift();
      if (found === undefined) continue;
      pairs.set(key, found);
      taken.add(found);
    }
  }
  return pairs;
}

export interface Compared {
  /** Fixed texts that are still those of the usual language, by their keys. */
  untranslated: readonly Item[];
  /** Usual fields that this language doesn't have. */
  missing: readonly Item[];
}
export function compared(draft: Draft, language: string): Compared {
  const pairs = counterparts(draft, language);
  const there = new Set(pairs.values());
  const usual = new Map(fieldsIn(draft, "").map(({ key, field }) => [key, field]));
  return {
    untranslated: fieldsIn(draft, language).filter(({ key, field }) => {
      const from = usual.get(pairs.get(key) ?? "");
      return (
        field.FieldType === "StaticText" && Boolean(field.FieldValue?.trim()) && from?.FieldValue === field.FieldValue
      );
    }),
    missing: fieldsIn(draft, "").filter(({ key }) => !there.has(key)),
  };
}
