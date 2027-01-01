// SPDX-License-Identifier: AGPL-3.0-or-later
// A prescription on paper is one of the practice's layouts, filled by the API. Here: which layout, and how many go on one. How a sheet is
// drawn is the app's (app/sheets).
import { type Lists, prefOf } from "../../app/lists";
import { type Filled, layoutOf, type SheetField } from "../../app/sheets/drawing";
import { linesCutOff, pagesOf } from "../../app/sheets/measure";

export type Kind = "Rx" | "RxMulti" | "RxInstruction";
export type Layout = { BuiltIn: Kind } | { SheetDefNum: number };

/** For one prescription the default of the clinic or of the practice; for several, and for the patient's instructions, the first of its kind. */
export function layoutFor(
  kind: Kind,
  { SheetDefs, Prefs, ClinicPrefs }: Lists<"SheetDefs" | "Prefs" | "ClinicPrefs">,
  ClinicNum: number | null,
): Layout {
  const own = SheetDefs.filter((one) => one.SheetType === kind);
  const inOrder = own.toSorted(
    (one, other) => one.Description.localeCompare(other.Description) || one.SheetDefNum - other.SheetDefNum,
  );
  const ofClinic = ClinicPrefs.find(
    (one) => one.PrefName === "SheetsDefaultRx" && ClinicNum && one.ClinicNum === ClinicNum,
  );
  const chosen = Number(ofClinic?.ValueString ?? prefOf(Prefs, "SheetsDefaultRx"));
  const layout = kind === "Rx" ? own.find((one) => one.SheetDefNum === chosen) : inOrder[0];
  return layout ? { SheetDefNum: layout.SheetDefNum } : { BuiltIn: kind };
}

/** The layout that every practice has takes four on a sheet. */
export const builtInPlaces = 4;
/** Of a layout for several: as many as it has places for a whole one, with the drug, the patient and who prescribes. */
export function placesIn(fields: readonly { FieldName?: string }[]): number {
  const names = new Set(fields.map((one) => one.FieldName));
  return ["", "2", "3", "4", "5", "6"].filter((end) =>
    ["Drug", "prov.nameFL", "pat.nameFL", "pat.Birthdate"].every((name) => names.has(`${name}${end}`)),
  ).length;
}

export const inBatches = <T>(all: readonly T[], size: number): T[][] =>
  Array.from({ length: Math.ceil(all.length / size) }, (_, at) => all.slice(at * size, (at + 1) * size));

/** What is said of the drug, of one prescription or of several on a sheet. In an empty place of a sheet for several it is "VOID". */
const isOfDrug = ({ FieldName }: SheetField) =>
  /^(?:Drug|Sig|Disp|Refills|PatientInstruction)[2-6]?$/.test(FieldName ?? "");
const isFixed = ({ GrowthBehavior }: SheetField) => !GrowthBehavior || GrowthBehavior === "None";
const isEmptyPlace = ({ FieldName, FieldValue }: SheetField) =>
  /^Drug[2-6]?$/.test(FieldName ?? "") && FieldValue === "VOID";

const footOf = (sheet: Filled): number =>
  Math.max(
    0,
    ...pagesOf(layoutOf(sheet), { spills: true }).flatMap(({ fields }) => fields.map((one) => one.y + one.height)),
  );

/**
 * Every text that is longer than its place grows, also where the layout gives it a fixed one: no line lies over another one or is cut off, neither
 * of the directions nor of the patient's name over the birth date. What is below moves down, and a paper for one prescription gets as long as that.
 */
export function neverCut(sheet: Filled): Filled {
  const cut = new Set(layoutOf(sheet).fields.flatMap((field) => (linesCutOff(field) > 0 ? [field.key] : [])));
  const grown = {
    ...sheet,
    Fields: sheet.Fields.map((field) => {
      // The word is large on purpose, and moves nothing.
      if (isEmptyPlace(field)) return { ...field, Height: Math.max(field.Height ?? 0, (field.FontSize ?? 0) * 2) };
      return isFixed(field) && (isOfDrug(field) || cut.has(field))
        ? { ...field, GrowthBehavior: "DownLocal" as const }
        : field;
    }),
  };
  const { isOnePage, height } = layoutOf(grown);
  const foot = Math.ceil(footOf(grown));
  if (!isOnePage || foot <= height) return grown;
  const isAcross = grown.Sheet.IsLandscape;
  return { ...grown, Sheet: { ...grown.Sheet, ...(isAcross ? { Width: foot } : { Height: foot }) } };
}

/** Whether its texts need more papers than the layout has: one of several prescriptions would have its signature on another paper than its drug. */
export function isTorn(sheet: Filled): boolean {
  const Fields = sheet.Fields.map((field) => ({ ...field, GrowthBehavior: "None" as const }));
  const pages = (one: Filled) => pagesOf(layoutOf(one)).length;
  return pages(sheet) > pages({ ...sheet, Fields });
}
