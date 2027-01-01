// SPDX-License-Identifier: AGPL-3.0-or-later
// Letters to many patients on one layout: what is filled, for whom something is missing, and what is stored. After butLettersPreview_Click of
// FormRpTreatmentFinder in the Windows app.
import type { Operations, Schemas } from "../../api/types";
import { type Filled, undrawn } from "../sheets/drawing";
import { bottomOf, type Measure } from "./measure";

export interface LetterFor {
  PatNum: number;
  /** As the list shows them: "Demo, Ines". Never on the paper. */
  name: string;
  about?: string | undefined;
}
export type Sheet = Schemas["SheetFilled"];
/** What became of one: filled, or why not. */
export type Letter = { sheet: Sheet } | { error: unknown } | { isGone: true };

/** "patient.salutation" as words. */
const spoken = (name: string): string =>
  name
    .replace(/^(?:patient|pat|today)\./i, "")
    .replace(/([a-z\d])([A-Z])/g, "$1 $2")
    .toLowerCase();
/** What stands on the layout and has nothing for this patient, or a word in brackets that nobody knows. */
export function emptyIn({ Fields }: Filled): readonly string[] {
  const names = Fields.flatMap(({ FieldType, FieldName = "", FieldValue = "" }) => {
    // A city, state and zip code that aren't there leave their comma.
    if (FieldType === "OutputText") return /[\p{L}\p{N}]/u.test(FieldValue) ? [] : [spoken(FieldName)];
    return FieldType === "StaticText" ? [...FieldValue.matchAll(/\[[A-Za-z][\w:;. -]*\]/g)].map(([word]) => word) : [];
  });
  return [...new Set(names)];
}
/** Why a letter can't go on paper here. Nothing of one is ever cut off. */
export function whyNotPrinted(sheet: Filled, widthOf: Measure): string | undefined {
  const [first] = undrawn(sheet.Fields);
  if (first) return `The layout has a ${first}, which the web app can't print yet.`;
  const { Width = 850, Height = 1100, IsLandscape } = sheet.Sheet;
  const height = IsLandscape ? Width : Height;
  return bottomOf(sheet, widthOf) > height
    ? "The letter needs more than one page, which the web app can't print yet."
    : undefined;
}

type NewSheets = Operations["createSheets"]["Body"];
/** The very sheet that was printed, as the API stores a new one. */
export function storedOf({ Sheet, Fields }: Sheet): NewSheets {
  const { SheetNum: _, ShowInTerminal: __, DateTSheetEdited: ___, ...sheet } = Sheet;
  return {
    Sheets: [
      {
        Sheet: sheet,
        Fields: Fields.map(
          ({ SheetFieldNum: _, SheetNum: __, DateTimeSig: ___, UserSigned: ____, FieldValue, ...field }) => {
            const isBox = field.FieldType === "SigBox" || field.FieldType === "SigBoxPractice";
            return isBox || FieldValue === undefined ? field : { ...field, FieldValue };
          },
        ),
      },
    ],
  };
}

/** So many at once: the API takes up to 200, but an answer has an end too. */
export const atOnce = 40;
export const inParts = <One>(all: readonly One[], size: number): One[][] =>
  Array.from({ length: Math.ceil(all.length / size) }, (_, at) => all.slice(at * size, (at + 1) * size));
