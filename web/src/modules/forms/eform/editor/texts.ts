// SPDX-License-Identifier: AGPL-3.0-or-later
// The texts of a field in another language, each beside the usual one. They are stored as one text, of some kinds several of them divided by `|`, so
// none of them can have that sign. After the boxes "Language Translation" of the windows FrmEForm…Edit.
import { insuranceItems, medicationWords, personLabel } from "../rules";
import type { FieldDef, Item } from "./draft";
import { textIn } from "./layout";

export interface Pair {
  /** "Label", "Choice 2" */
  name: string;
  usual: string;
  /** Nothing where there is none yet. */
  text: string;
}

/** What one can say in other words. Nothing of rich text, which isn't changed here yet, and of a kind that nobody knows. */
function usualOf({
  FieldType,
  ValueLabel = "",
  PickListVis = "",
}: FieldDef): readonly (readonly [string, string])[] | null {
  switch (FieldType) {
    case "TextField":
    case "DateField":
    case "CheckBox":
    case "SigBox":
      return [["Label", ValueLabel]];
    case "PatientList":
      return [["Label", personLabel(ValueLabel)]];
    case "RadioButtons":
      return [["Label", ValueLabel], ...PickListVis.split("|").map((one, at) => [`Choice ${at + 1}`, one] as const)];
    case "InsPick": {
      const [none = "", fresh = "", existing = ""] = insuranceItems(PickListVis);
      return [
        ["Label", ValueLabel],
        ["Choice: None", none],
        ["Choice: New", fresh],
        ["Choice: Existing", existing],
      ];
    }
    case "MedicationList": {
      const words = medicationWords(ValueLabel);
      return [
        ["Title", words.title],
        ["Header Col 1", words.name],
        ["Header Col 2", words.strength],
        ["Delete", "Delete"],
        ["Add", "Add"],
        ["None", "None"],
      ];
    }
    default:
      return null;
  }
}
export const isTranslated = (field: FieldDef): boolean => usualOf(field) !== null;

export function textsOf(field: FieldDef, language: string): readonly Pair[] {
  const usual = usualOf(field) ?? [];
  const stored = textIn(field, language);
  // One text has no parts, whatever signs are in it. Of several the patient reads none when one is lacking: then all of them lack.
  const parts = stored === undefined ? [] : usual.length === 1 ? [stored] : stored.split("|");
  const isWhole = parts.length === usual.length;
  return usual.map(([name, words], at) => ({ name, usual: words, text: isWhole ? (parts[at] ?? "") : "" }));
}

/** With these texts, in their order. Without any the language goes from the field, and the patient reads the usual words. */
export function withTexts(field: FieldDef, language: string, texts: readonly string[]): FieldDef {
  const others = field.Translations.filter((one) => one.Language !== language);
  if (texts.every((one) => one === "")) return { ...field, Translations: others };
  const Translation = texts.map((one) => (texts.length > 1 ? one.replaceAll("|", "") : one)).join("|");
  const at = field.Translations.findIndex((one) => one.Language === language);
  const given = { Language: language, Translation };
  return { ...field, Translations: at < 0 ? [...others, given] : field.Translations.with(at, given) };
}
/** When one leaves a text that is empty beside others that aren't: a patient would read nothing there. So it takes the usual words. */
export function filledUp(field: FieldDef, language: string): FieldDef {
  const pairs = textsOf(field, language);
  if (pairs.every(({ text }) => text === "")) return field;
  const next = pairs.map(({ usual, text }) => (text.trim() ? text : usual));
  return pairs.some(({ text }, at) => text !== next[at]) ? withTexts(field, language, next) : field;
}

export interface Count {
  /** Fields that have words, and those of them that lack some in this language. */
  all: number;
  missing: readonly string[];
  /** Whose words are those of the usual language: meant so, or never translated. */
  same: readonly string[];
}
/** Labels count too, though their rich text is changed in the Windows app. */
export function countIn(items: readonly Item[], language: string): Count {
  const count = { all: 0, missing: [] as string[], same: [] as string[] };
  for (const { key, field } of items) {
    const isLabel = field.FieldType === "Label";
    const pairs = isLabel
      ? [{ usual: field.ValueLabel ?? "", text: textIn(field, language) ?? "" }]
      : textsOf(field, language);
    const own = pairs.filter(({ usual }) => usual.trim() !== "");
    if (own.length === 0) continue;
    count.all += 1;
    if (own.some(({ text }) => !text.trim())) count.missing.push(key);
    else if (own.some(({ usual, text }) => usual === text)) count.same.push(key);
  }
  return count;
}

/** "Declined to Specify,spa,Tahitian", as the practice's setting has them: without who says none. */
export const languagesOfPractice = (setting: string): readonly string[] =>
  setting
    .split(",")
    .map((one) => one.trim())
    .filter((one) => one !== "" && one !== "Declined to Specify");
