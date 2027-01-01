// SPDX-License-Identifier: AGPL-3.0-or-later
// What keeps a layout from being saved (FrmEFormDef and FrmEFormDefEdit). A fault that was there before doesn't count, unless the server refuses it.

import { textOfLabel } from "../rich";
import { minor } from "../rules";
import { lacksValue } from "./conditions";
import type { Def, Draft, FieldDef, Whole } from "./draft";
import { languageName, titleOf } from "./layout";
import { listFaults } from "./lists";
import { labelOf } from "./order";
import { rowsOf } from "./question";
import { textsOf } from "./texts";

export const words: Readonly<Partial<Record<keyof Def, string>>> = {
  Description: "Description",
  FormType: "Type",
  ShowLabelsBold: "Labels Bold",
  MaxWidth: "Max Width",
  SpaceBelowEachField: "Space Below",
  SpaceToRightEachField: "Space to Right",
  SaveImageCategory: "Save to Image Cat",
};
export type Faults = Partial<Record<keyof Def, string>>;

/** What was typed and is no number. */
export const noNumber = Number.NaN;
const isWithin = (value: number | undefined, least: number, most: number) =>
  value !== undefined && Number.isInteger(value) && value >= least && value <= most;

export function faultsOf({ def }: Draft, base: Whole): Faults {
  const hasChanged = (name: keyof Def) => !Object.is(def[name], base.def[name]);
  const space = "A whole number from 0 to 100, or nothing.";
  return {
    ...(!def.Description?.trim() && { Description: "A description is needed." }),
    ...(hasChanged("MaxWidth") && !isWithin(def.MaxWidth, 50, 1000) && { MaxWidth: "A whole number from 50 to 1000." }),
    ...(hasChanged("SpaceBelowEachField") &&
      !isWithin(def.SpaceBelowEachField, -1, 100) && { SpaceBelowEachField: space }),
    ...(hasChanged("SpaceToRightEachField") &&
      !isWithin(def.SpaceToRightEachField, -1, 100) && { SpaceToRightEachField: space }),
  };
}

const numbers: Readonly<Record<string, { least: number; most: number; text: string }>> = {
  Width: { least: 0, most: 9999, text: "A whole number, or nothing." },
  MinWidth: { least: 0, most: 9999, text: "A whole number, or nothing." },
  WidthLabel: { least: 0, most: 9999, text: "A whole number, or nothing." },
  FontScale: { least: 50, most: 300, text: "A whole number from 50 to 300." },
  SpaceBelow: { least: -1, most: 200, text: "A whole number from 0 to 200, or nothing." },
  SpaceToRight: { least: -1, most: 200, text: "A whole number from 0 to 200, or nothing." },
};
type NumberName = "Width" | "MinWidth" | "WidthLabel" | "FontScale" | "SpaceBelow" | "SpaceToRight";
/** What was stored before and is no better stays as it is. */
export function numberFault(name: NumberName, field: FieldDef, was: FieldDef | undefined): string | null {
  const rule = numbers[name];
  if (!rule || field[name] === undefined || Object.is(field[name], was?.[name])) return null;
  return isWithin(field[name], rule.least, rule.most) ? null : rule.text;
}

export interface FieldFault {
  key: string;
  text: string;
}
const isBreak = (field: { FieldType?: string } | undefined) => field?.FieldType === "PageBreak";
/** A page on which nothing stands. Between two others the server takes none; at the beginning and the end only what was there before. */
export function fieldFaults({ items }: Draft, base: Whole): readonly FieldFault[] {
  const faults: FieldFault[] = [];
  const before = new Map(base.fields.map((field) => [field.EFormFieldDefNum, field]));
  items.forEach((item, at) => {
    const { key, field } = item;
    const was = before.get(field.EFormFieldDefNum);
    const isOther =
      was?.ConditionalParent !== field.ConditionalParent || was?.ConditionalValue !== field.ConditionalValue;
    if (isOther && lacksValue(item, items))
      faults.push({ key, text: `Choose the answers by which “${titleOf(item)}” shows.` });
    for (const { Language, Translation } of field.Translations) {
      if (was?.Translations.some((one) => one.Language === Language && one.Translation === Translation)) continue;
      const lacking = textsOf(field, Language).filter(({ usual, text }) => usual.trim() && !text.trim());
      for (const { usual } of lacking)
        faults.push({ key, text: `In ${languageName(Language)} a patient would read nothing for “${usual}”.` });
    }
    for (const name of Object.keys(numbers) as NumberName[]) {
      const wrong = numberFault(name, field, was);
      if (wrong) faults.push({ key, text: `${name} of “${titleOf(item)}”: ${wrong}` });
    }
    if (
      field.FieldType === "Label" &&
      (!was || was.ValueLabel !== field.ValueLabel) &&
      !textOfLabel(field.ValueLabel ?? "")
    )
      faults.push({ key, text: "The label has no words yet." });
    const words = field.FieldType === "Label" ? textOfLabel(field.ValueLabel ?? "") : labelOf(item);
    if (words.trim().toLowerCase() === minor.toLowerCase() && was?.ValueLabel !== field.ValueLabel)
      faults.push({
        key,
        text: `“${minor}” is the program's own word for a patient who is a minor, and can't be a label.`,
      });
    const isOtherList = was?.PickListVis !== field.PickListVis || was?.PickListDb !== field.PickListDb;
    if (field.FieldType === "RadioButtons" && isOtherList && rowsOf(field).length < 2)
      faults.push({ key, text: `“${titleOf(item)}” needs at least two choices.` });
    if (/^(?:allergy|problem):\s*$/.test(field.DbLink ?? "") && was?.DbLink !== field.DbLink)
      faults.push({
        key,
        text: `Choose the ${field.DbLink?.startsWith("allergy") ? "allergy" : "problem"} to which “${titleOf(item)}” belongs.`,
      });
    const isOtherQuestion = isOtherList || was?.ValueLabel !== field.ValueLabel || was?.DbLink !== field.DbLink;
    if (isOtherQuestion) for (const text of listFaults(item, items, titleOf(item))) faults.push({ key, text });
    if (!isBreak(field)) return;
    if (at > 0 && isBreak(items[at - 1]?.field))
      faults.push({ key, text: "Nothing stands on the page before this page break." });
    else if (at === 0 && !isBreak(base.fields[0]))
      faults.push({ key, text: "Nothing stands before the first page break." });
    else if (at === items.length - 1 && !isBreak(base.fields.at(-1)))
      faults.push({ key, text: "Nothing stands after the last page break." });
  });
  return faults;
}
