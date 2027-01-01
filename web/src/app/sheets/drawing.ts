// SPDX-License-Identifier: AGPL-3.0-or-later
// A sheet that the API has filled, as it goes on paper: what can be drawn, and how a text that needs more lines than its place has pushes
// down what is below it.
import type { Schemas } from "../../api/types";

export type Filled = Pick<Schemas["SheetFilled"], "Sheet" | "Fields">;
export type SheetField = Schemas["SheetField"];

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
/** What this page can't draw yet, if the layout has any of it. Half a sheet is none, so it isn't printed then. */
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
