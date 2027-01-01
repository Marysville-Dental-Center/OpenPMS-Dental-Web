// SPDX-License-Identifier: AGPL-3.0-or-later
// A label has fixed places. A name that is too long for its place is written smaller, and where that isn't enough it takes another line and moves
// down what is below it: nothing on a label is cut off.
import { type Filled, isText, type SheetField } from "../../app/sheets/drawing";
import { widthOf } from "../../app/sheets/measure";

/** In points. Smaller ones can't be read on a label. */
const smallest = 7;

export function fitted(sheet: Filled): Filled {
  const fit = (field: SheetField): SheetField => {
    const { FieldValue = "", Width = 0 } = field;
    if (!isText(field) || !FieldValue.trim() || Width <= 0) return field;
    const usual = field.FontSize || sheet.Sheet.FontSize || 9;
    const look = { isBold: field.FontIsBold ?? false, family: field.FontName || sheet.Sheet.FontName || "Arial" };
    // A line needs a third of the letters' size more than they take.
    const isIn = (size: number) =>
      FieldValue.split(/\r?\n/).every((line) => widthOf(line, { size, ...look }) + (size * 100) / 72 / 3 <= Width);
    let size = usual;
    while (size > smallest && !isIn(size)) size = Math.max(smallest, size - 0.5);
    if (isIn(size)) return size === usual ? field : { ...field, FontSize: size };
    return { ...field, FontSize: size, GrowthBehavior: "DownLocal" };
  };
  return { ...sheet, Fields: sheet.Fields.map(fit) };
}
