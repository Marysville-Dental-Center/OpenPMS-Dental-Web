// SPDX-License-Identifier: AGPL-3.0-or-later
// A built-in prescription that the API has filled: the texts are the API's, the places are ours. The API has a copy of the built-in layouts of its own,
// which can be an older one with room for two lines of directions only. After OwnPrescriptionLayout of the Windows app, so both give the same paper.
import type { Filled, SheetField } from "../../app/sheets/drawing";
import type { Kind } from "./sheet";

/** As an older server has them. Any others stay as they come, also newer ones than ours. */
const hasOldPlaces = (fields: readonly SheetField[]): boolean => {
  const sigs = fields.filter((one) => /^Sig[2-4]?$/.test(one.FieldName ?? ""));
  const instruction = fields.find((one) => one.FieldName === "rxpat.PatientInstruction");
  return sigs.length > 0
    ? sigs.every(({ Width, Height }) => Width === 325 && Height === 28)
    : instruction?.GrowthBehavior === "None";
};

/** A fixed text has no name: it is known by its words. */
const keyOf = ({ FieldType, FieldName, FieldValue }: SheetField): string =>
  [FieldType, FieldName ?? "", FieldType === "StaticText" && FieldValue?.replaceAll("\r\n", "\n")].join("|");
const byPlace = (one: SheetField, other: SheetField) =>
  (one.YPos ?? 0) - (other.YPos ?? 0) || (one.XPos ?? 0) - (other.XPos ?? 0);

/** Each field with its own in our layout. Nothing if one of them has none: half of each layout could lack a part of the prescription. */
function paired(
  fields: readonly SheetField[],
  ours: readonly SheetField[],
): ReadonlyMap<SheetField, SheetField> | null {
  if (fields.length !== ours.length) return null;
  const left = new Map<string, SheetField[]>();
  for (const one of ours.toSorted(byPlace)) left.set(keyOf(one), [...(left.get(keyOf(one)) ?? []), one]);
  const pairs = new Map<SheetField, SheetField>();
  // Several alike, as the four times "Refills:", are in the same order on both.
  for (const field of fields.toSorted(byPlace)) {
    const own = left.get(keyOf(field))?.shift();
    if (!own) return null;
    pairs.set(field, own);
  }
  return pairs;
}

/** Our layouts, which the web server's papers have as well. Of some length, so they are read only where they are needed. */
const layouts = async () =>
  (await import("../../../../crates/web-server/src/papers/filled/prescriptions.json")).default as Record<
    Kind,
    readonly unknown[]
  >;

export async function inOurPlaces(sheet: Filled, kind: Kind): Promise<Filled> {
  const fields = sheet.Fields.filter((one) => one.FieldType !== "Parameter");
  if (!hasOldPlaces(fields)) return sheet;
  const pairs = paired(fields, (await layouts())[kind] as readonly SheetField[]);
  if (!pairs) return sheet;
  const Fields = sheet.Fields.map((field): SheetField => {
    const own = pairs.get(field);
    if (!own) return field;
    // What isn't said there is as usual: no name, not bold, no growing.
    const { FieldType: _, FieldName: __, FieldValue: ___, FontSize, GrowthBehavior = "None", ...place } = own;
    // The large VOID of an unused place, which the filling makes, keeps its size.
    const isVoid = field.GrowthBehavior === "FillDown";
    return {
      ...field,
      FontIsBold: false,
      ...place,
      ...(!isVoid && FontSize && { FontSize }),
      ...(!isVoid && { GrowthBehavior }),
    };
  });
  return { ...sheet, Fields };
}
