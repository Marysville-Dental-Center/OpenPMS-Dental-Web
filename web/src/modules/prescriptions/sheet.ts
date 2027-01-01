// SPDX-License-Identifier: AGPL-3.0-or-later
// A prescription on paper is one of the practice's layouts, filled by the API. Here: which layout, how many go on one, and how a text that
// needs more lines than its place has pushes down what is below it.
import type { Schemas } from "../../api/types";
import { type Lists, prefOf } from "../../app/lists";

export type Filled = Schemas["SheetFilled"];
export type SheetField = Schemas["SheetField"];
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

export const isText = ({ FieldType }: SheetField): boolean =>
  FieldType === "OutputText" || FieldType === "StaticText" || FieldType === "InputField";

const drawn: readonly SheetField["FieldType"][] = [
  "OutputText",
  "StaticText",
  "InputField",
  "Line",
  "Rectangle",
  "CheckBox",
  "Image",
  // Nothing of these is on the paper.
  "Parameter",
  "MobileHeader",
  "MobileStaticText",
];
const named: Partial<Record<NonNullable<SheetField["FieldType"]>, string>> = {
  PatImage: "picture of the patient",
  SigBox: "signature box",
  SigBoxPractice: "signature box",
  ComboBox: "field with a choice",
  Special: "tooth chart",
};
/** What this page can't draw yet, if the layout has any of it. Half a prescription is none, so it isn't printed then. */
export const undrawn = (fields: readonly SheetField[]): readonly string[] => [
  ...new Set(
    fields.flatMap(({ FieldType, FieldValue }) =>
      !FieldType || drawn.includes(FieldType) || (FieldType === "PatImage" && !FieldValue)
        ? []
        : [named[FieldType] ?? FieldType.toLowerCase()],
    ),
  ),
];

const topOf = (field: SheetField) => field.YPos ?? 0;
const bottomOf = (field: SheetField) => topOf(field) + (field.Height ?? 0);
const isBeside = (one: SheetField, other: SheetField) =>
  (one.XPos ?? 0) < (other.XPos ?? 0) + (other.Width ?? 0) && (other.XPos ?? 0) < (one.XPos ?? 0) + (one.Width ?? 0);

/** `heightOf`: what its text needs. What grows moves everything below it (`DownGlobal`), or what it would run into, and so on downwards. */
export function grown(fields: readonly SheetField[], heightOf: (field: SheetField) => number): SheetField[] {
  const inTurn = fields
    .map((field) => ({ field, from: field }))
    .toSorted((one, other) => topOf(one.field) - topOf(other.field));
  for (const [at, one] of inTurn.entries()) {
    const { field, from } = one;
    const more = Math.ceil(heightOf(from)) - (field.Height ?? 0);
    if (!isText(field) || !field.GrowthBehavior || field.GrowthBehavior === "None" || more <= 0) continue;
    const below = inTurn.slice(at + 1).filter((other) => topOf(other.field) > topOf(field));
    const pushing = [field];
    const moved = below.filter(({ field: other }) => {
      const isPushed =
        field.GrowthBehavior === "DownGlobal" ||
        pushing.some(
          (upper, index) =>
            (isBeside(upper, other) && topOf(other) <= bottomOf(upper) + more) ||
            (index > 0 && topOf(upper) === topOf(other)),
        );
      if (isPushed) pushing.push(other);
      return isPushed;
    });
    one.field = { ...field, Height: (field.Height ?? 0) + more };
    for (const other of moved) other.field = { ...other.field, YPos: topOf(other.field) + more };
  }
  return inTurn.map(({ field }) => field);
}
