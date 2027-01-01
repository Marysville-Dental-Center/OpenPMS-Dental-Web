// SPDX-License-Identifier: AGPL-3.0-or-later
// A layout as the page for filling draws it, in one of its languages. After EForms.TranslateFields of the Windows app.
import { empty } from "../draft";
import { type Field, medicationWords, nameOf } from "../rules";
import type { FieldDef, Item } from "./draft";

/** The text of a field in a language, as it is stored: of some kinds several ones, divided by `|`. */
export const textIn = ({ Translations }: FieldDef, language: string): string | undefined =>
  language ? Translations.find((one) => one.Language === language)?.Translation : undefined;

export const objectIn = (text: string): Record<string, unknown> => {
  try {
    const read: unknown = JSON.parse(text);
    return typeof read === "object" && read !== null ? (read as Record<string, unknown>) : {};
  } catch {
    return {};
  }
};

/** What is different in this language. A text that isn't whole counts as none, as in the program. */
function translated({ FieldType, ValueLabel = "", PickListVis = "" }: FieldDef, text: string): Partial<Field> {
  const parts = text.split("|");
  const [label = "", ...others] = parts;
  if (FieldType === "RadioButtons" || FieldType === "InsPick")
    return others.length === PickListVis.split("|").length ? { ValueLabel: label, PickListVis: others.join("|") } : {};
  if (FieldType === "PatientList") return { ValueLabel: JSON.stringify({ ...objectIn(ValueLabel), Label: text }) };
  if (FieldType === "MedicationList") {
    if (parts.length !== 6) return {};
    const [Title, HeaderCol1, HeaderCol2, StrDelete, StrAdd, StrNone] = parts;
    const given = { Title, HeaderCol1, HeaderCol2, StrDelete, StrAdd, StrNone };
    return { ValueLabel: JSON.stringify({ ...objectIn(ValueLabel), ...given }) };
  }
  return { ValueLabel: text };
}

/** As it is in a form that is made of this layout. Conditions go by the English words, which it has beside the others. */
export function fieldOf({ key, field }: Item, language = ""): Field {
  const { Translations: _, EFormFieldDefNum: __, ...given } = field;
  const text = textIn(field, language);
  return {
    ...empty,
    ...given,
    key,
    ValueLabelEnglish: field.ValueLabel ?? "",
    PickListVisEnglish: field.PickListVis ?? "",
    ...(text !== undefined && translated(field, text)),
  };
}

const kinds: Readonly<Record<string, string>> = {
  TextField: "Text Box",
  Label: "Label",
  DateField: "Date Field",
  CheckBox: "Check Box",
  RadioButtons: "Radio Buttons",
  SigBox: "Signature Box",
  PageBreak: "Page Break",
  MedicationList: "Medication List",
  PatientList: "Patient List",
  InsPick: "Ins Pick",
};
export const isKnown = ({ FieldType }: FieldDef): boolean => Object.hasOwn(kinds, FieldType ?? "");
/** As the buttons of the Windows app call them. */
export const kindOf = (field: FieldDef): string =>
  (isKnown(field) ? kinds[field.FieldType ?? ""] : undefined) ?? field.FieldType ?? "";

/** What one calls a field in a list: its words, or else its link, or its kind. */
export function titleOf(item: Item): string {
  const { field } = item;
  const name =
    field.FieldType === "MedicationList" ? medicationWords(field.ValueLabel ?? "").title : nameOf(fieldOf(item));
  const words = name.replace(/\s+/g, " ").trim();
  if (words) return words.length > 70 ? `${words.slice(0, 70)}…` : words;
  return field.DbLink || (field.FieldType === "PageBreak" ? "Page Break" : "(no label)");
}

const collate = new Intl.Collator("en-US", { sensitivity: "base" }).compare;
/** In which it has any text beside the usual one, as they are stored. */
export const languagesIn = (fields: readonly FieldDef[]): readonly string[] =>
  [...new Set(fields.flatMap(({ Translations }) => Translations.map(({ Language }) => Language)))].sort(collate);

const spoken = new Intl.DisplayNames("en-US", { type: "language" });
/** "Spanish" for "spa". A practice can also have one of its own, which stays as it is. */
export function languageName(code: string): string {
  try {
    return spoken.of(code) ?? code;
  } catch {
    return code;
  }
}
