// SPDX-License-Identifier: AGPL-3.0-or-later
// What a filled sheet says, by the names of its fields: text that was typed, boxes that were ticked, dates and telephone numbers as patients
// write them. After FormSheetImport.cs of the Windows app.
import type { Schemas } from "../../../api/types";
import { type Day, readDate } from "../../../ui/dates";

export type SheetField = Schemas["SheetField"];

const isMarked = ({ FieldValue }: SheetField) => (FieldValue ?? "") !== "";

export interface Answers {
  has: (...names: readonly string[]) => boolean;
  /** What was typed; null when the form doesn't ask for it. */
  typed: (name: string) => string | null;
  /** The box that is ticked among those of one name; "" when none is. */
  ticked: (name: string) => string | null;
  isTicked: (name: string) => boolean;
  /** All fields whose names begin so. */
  startingWith: (start: string) => readonly SheetField[];
  /** A sheet that another practice sent along with the patient: it has words where others have boxes. */
  isTransfer: boolean;
}

export function answersOf(fields: readonly SheetField[]): Answers {
  const typed = (name: string) => {
    const field = fields.find((one) => one.FieldType === "InputField" && one.FieldName === name);
    return field ? (field.FieldValue ?? "").trim() : null;
  };
  const boxes = (name: string) => fields.filter((one) => one.FieldType === "CheckBox" && one.FieldName === name);
  return {
    has: (...names) => fields.some(({ FieldName = "" }) => names.includes(FieldName)),
    typed,
    ticked: (name) => {
      const all = boxes(name);
      if (all.length === 0) return null;
      return all.find(({ FieldValue }) => FieldValue === "X")?.RadioButtonValue ?? "";
    },
    isTicked: (name) => boxes(name)[0]?.FieldValue === "X",
    startingWith: (start) => fields.filter(({ FieldName = "" }) => FieldName.startsWith(start)),
    isTransfer: fields.some((one) => one.FieldName === "isTransfer" && /^(1|true)$/i.test(one.FieldValue ?? "")),
  };
}

/** What the boxes Yes and No of one question say. */
export function yesNoOf(boxes: readonly SheetField[]): "Y" | "N" | "" {
  const box = boxes.find(isMarked);
  if (!box) return "";
  return box.RadioButtonValue === "Y" ? "Y" : "N";
}

/** Ten digits as (503)555-0100, as the chart has them; what follows them stays. */
export const phoneText = (text: string): string =>
  text.replace(/^\+?(1?)[-. ]?\(?(\d{3})\)?[-. ]?(\d{3})[-. ]?(\d{4})(?!\d)/, "$1($2)$3-$4");

/** Two letters are the sign of a state. */
export const stateText = (text: string): string => (/^[a-z]{2}$/i.test(text) ? text.toUpperCase() : text);

const masks = "xX*#\\u2022";
/** A number of which only the end shows, as a form is filled beforehand for somebody who may not see it: no answer. */
export function isMaskedNumber(text: string, shown: string): boolean {
  const plain = (one: string) => one.replace(/[-.\s]/g, "");
  return (
    new RegExp(`^[${masks}]{2,}[\\p{L}\\d]{0,4}$`, "u").test(plain(text)) ||
    (/[xX*#]/.test(text) && plain(text) === plain(shown))
  );
}
export const isMaskedDate = (text: string): boolean =>
  new RegExp(`^(?=(?:.*[${masks}]){2})[${masks}\\d]+$`, "u").test(text.replace(/[-./\s]/g, ""));

/** Where the day comes first, by the preference LanguageAndRegion. */
const dayFirst = new Set("ar-JO en-CA en-GB en-ES en-MX en-PR nl-NL da-DK en-IN en-AU en-NZ".split(" "));

/** A date as the patient wrote it. One from the web is written as in the practice's region. Null: nobody can read it. */
export function birthdateOf(
  text: string,
  { isFromWeb, region, today }: { isFromWeb: boolean; region: string; today: Day },
): Day | null {
  const parts = /^(\d{1,2})[-./\\](\d{1,2})[-./\\](\d{2,4})$/.exec(text);
  const isDayFirst = isFromWeb && parts && dayFirst.has(region);
  const { value } = readDate(isDayFirst ? `${parts[2]}/${parts[1]}/${parts[3]}` : text.replaceAll("\\", "/"), today);
  // Nobody is born tomorrow: two digits of a year are of the last century then.
  if (value && value > today && parts?.[3]?.length === 2) return `19${value.slice(2)}`;
  return value && value <= today ? value : null;
}
