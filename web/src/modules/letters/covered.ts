// SPDX-License-Identifier: AGPL-3.0-or-later
// A paper has birth dates and Social Security numbers in full; a screen doesn't show them. So a preview has an x for each of their digits.
import { type Filled, isText } from "../../app/sheets/drawing";

export const covered =
  "The birth date and the Social Security number are covered on the screen. The paper has them in full.";

const x = (text: string) => text.replace(/\d/g, "x");
/** As a field of a letter or of a layout is called: `Birthdate`, `RefSSN`, `birthdate`. */
const isPrivate = (name: string) => /birthdate|ssn|dob/i.test(name);
/** Such a word in a text of the layout: `[birthdate]`. */
const isPrivateWord = (text: string) => [...text.matchAll(/\[([^\]]+)\]/g)].some(([, name = ""]) => isPrivate(name));
const shaped = /\b\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4}\b|\b\d{4}-\d{2}-\d{2}\b|\b\d{3}-?\d{2}-?\d{4}\b/g;

/** The values of a letter by their names, for its preview. */
export const coveredValues = (values: ReadonlyMap<string, string>): ReadonlyMap<string, string> =>
  new Map([...values].map(([name, value]) => [name, isPrivate(name) ? x(value) : value]));

/** `texts`: what the layout itself has for its printed texts, before they are filled. */
export function coveredSheet<Sheet extends Pick<Filled, "Fields">>(sheet: Sheet, texts: readonly string[]): Sheet {
  const isInTexts = texts.some(isPrivateWord);
  return {
    ...sheet,
    Fields: sheet.Fields.map((field) => {
      const { FieldType, FieldName = "", FieldValue } = field;
      if (!isText(field) || !FieldValue) return field;
      if (isPrivate(FieldName)) return { ...field, FieldValue: x(FieldValue) };
      // Which of its dates it is can't be told any more, so none of them shows.
      return FieldType === "StaticText" && isInTexts ? { ...field, FieldValue: FieldValue.replace(shaped, x) } : field;
    }),
  };
}
