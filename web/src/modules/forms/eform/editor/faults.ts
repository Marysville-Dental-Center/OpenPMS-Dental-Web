// SPDX-License-Identifier: AGPL-3.0-or-later
// What keeps a layout from being saved (FrmEFormDef and FrmEFormDefEdit). A fault that was there before doesn't count, unless the server refuses it.
import { lacksValue } from "./conditions";
import type { Def, Draft, Whole } from "./draft";
import { languageName, titleOf } from "./layout";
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
