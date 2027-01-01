// SPDX-License-Identifier: AGPL-3.0-or-later
// The text of a letter that somebody has written elsewhere: it takes the place of the words "letter text" on the layout, which the practice's own
// letters and those that come with the program have. It goes in last, so that nothing in it is read as a field of the letter.
import { onSession } from "../../api/client";
import type { Schemas } from "../../api/types";

type Filled = Schemas["SheetFilled"];
type Field = { FieldType?: string; FieldName?: string; FieldValue?: string };

export const isBody = ({ FieldType, FieldValue = "" }: Field): boolean =>
  FieldType === "StaticText" && FieldValue.trim().toLowerCase() === "letter text";

export const withBody = (filled: Filled, text: string): Filled => ({
  ...filled,
  Fields: filled.Fields.map((one) => (isBody(one) ? { ...one, FieldValue: text } : one)),
});

/** A letter of these is kept as its PDF, and only the page that fills it can make that. */
export const isKeptAsPdf = ({ Sheet, Fields }: Filled): boolean =>
  Sheet.SheetType === "ReferralLetter" &&
  Fields.some(
    ({ FieldType, FieldName }) =>
      (FieldType === "Special" && FieldName === "toothChart") ||
      (FieldType === "Grid" && FieldName === "ReferralLetterProceduresCompleted"),
  );

type Lists = {
  SheetDefs: readonly { SheetDefNum: number; SheetType: string }[];
  SheetFieldDefs: readonly (Field & { SheetDefNum: number | null })[];
};
/** The practice's first layout of the type that has a place for the text, else the one that comes with the program. */
export function letterLayout<Type extends "PatientLetter" | "ReferralLetter">(
  type: Type,
  lists: Lists | undefined,
): { SheetDefNum: number } | { BuiltIn: Type } {
  const own = lists?.SheetDefs.find(
    (one) =>
      one.SheetType === type &&
      lists.SheetFieldDefs.some((field) => field.SheetDefNum === one.SheetDefNum && isBody(field)),
  );
  return own ? { SheetDefNum: own.SheetDefNum } : { BuiltIn: type };
}

// ---- From one page to the other --------------------------------------------------------------------------------------------------------

/** In the memory of the page alone, so after a reload there is none. An address never has a text, only the number by which it is found here. */
const texts = new Map<string, string>();
let last = 0;
let isListening = false;
/** For the address of the page that fills the letter: `&Body=3`. Only the newest is kept, and none once nobody is signed in. */
export function handOver(text: string): string {
  if (!isListening) onSession((session) => session === null && texts.clear());
  isListening = true;
  texts.clear();
  last += 1;
  texts.set(String(last), text);
  return String(last);
}
export const handedText = (key: string): string | null => texts.get(key) ?? null;
