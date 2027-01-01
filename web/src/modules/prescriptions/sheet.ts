// SPDX-License-Identifier: AGPL-3.0-or-later
// A prescription on paper is one of the practice's layouts, filled by the API. Here: which layout, and how many go on one. How a sheet is
// drawn is the app's (app/sheets).
import { type Lists, prefOf } from "../../app/lists";
import type { Filled, SheetField } from "../../app/sheets/drawing";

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

/** What a patient takes, and how: of one prescription, or of several on a sheet. */
const isOfDrug = ({ FieldName }: SheetField) =>
  /^(?:Drug|Sig|Disp|Refills|PatientInstruction)[2-6]?$/.test(FieldName ?? "");

/** What is said of the drug grows also where the layout gives it a fixed place: no line of it lies over another one or is cut off. */
export const neverCut = (sheet: Filled): Filled => ({
  ...sheet,
  Fields: sheet.Fields.map((field) =>
    isOfDrug(field) && (!field.GrowthBehavior || field.GrowthBehavior === "None")
      ? { ...field, GrowthBehavior: "DownLocal" }
      : field,
  ),
});
