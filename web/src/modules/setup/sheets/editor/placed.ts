// SPDX-License-Identifier: AGPL-3.0-or-later
// A field of a layout as app/sheets/measure.ts takes it.
import { type Growth, linesCutOff, type OnPage, type Placed, pagesOf } from "../../../../app/sheets/measure";
import type { Def, FieldDef, Item } from "./draft";
import { kindOfField } from "./rules";

const isText = ({ FieldType }: FieldDef) =>
  FieldType === "StaticText" || FieldType === "OutputText" || FieldType === "InputField";
/** Fixed words as they are; of a field that is filled later, which one it is. */
const wordsOf = (field: FieldDef): string =>
  field.FieldType === "StaticText" ? (field.FieldValue ?? "") : field.FieldName || kindOfField(field.FieldType);

/** `growth`: on the paper where one works, nothing moves. */
export const placedOf = (def: Def, { key, field }: Item, growth: Growth = "None"): Placed<string> => ({
  key,
  x: field.XPos ?? 0,
  y: field.YPos ?? 0,
  width: field.Width ?? 0,
  height: field.Height ?? 0,
  growth,
  content: isText(field)
    ? {
        kind: "text",
        text: wordsOf(field),
        font: {
          family: field.FontName || def.FontName || "Arial",
          size: field.FontSize || def.FontSize || 9,
          isBold: field.FontIsBold ?? false,
        },
        align: field.TextAlign ?? "Left",
      }
    : { kind: "line" },
});
export const growthOf = ({ GrowthBehavior }: FieldDef): Growth =>
  GrowthBehavior === "DownLocal" || GrowthBehavior === "DownGlobal" ? GrowthBehavior : "None";

/** Larger than any paper, so that nothing ends or moves. */
const endless = { width: 5000, height: 50_000, isOnePage: true };
const known = new WeakMap<FieldDef, { by: string; drawn: OnPage<string> | undefined }>();
/**
 * A field where it stands in the layout, with the lines of its text. Each is measured alone: on the paper where one works nothing makes room for another.
 * It is kept as long as the field is the same, so that only what changes is measured again.
 */
export function drawnAlone(def: Def, field: FieldDef): OnPage<string> | undefined {
  const by = `${def.FontName} ${def.FontSize}`;
  const before = known.get(field);
  if (before?.by === by) return before.drawn;
  const fields = [placedOf(def, { key: "", field })];
  // Fixed words show whole, also below their place. The name of a field that is filled later ends with it, and covers nothing else.
  const drawn = pagesOf({ ...endless, fields }, { spills: field.FieldType === "StaticText" })[0]?.fields[0];
  known.set(field, { by, drawn });
  return drawn;
}

const showsAll = (def: Def, field: FieldDef): boolean => linesCutOff(placedOf(def, { key: "", field })) === 0;
/** The least height with which all its words are seen on paper, at the width that it has. Words in brackets count as they stand here. */
export function fittingHeight(def: Def, field: FieldDef, most: number): number {
  let Height = 1;
  while (Height < most && !showsAll(def, { ...field, Height })) Height++;
  return Height;
}
/** The least width, at the height that it has. */
export function fittingWidth(def: Def, field: FieldDef, most: number): number {
  const fits = (Width: number) => showsAll(def, { ...field, Width });
  let Width = 1;
  // In large steps first: a long text in a low field would take long.
  for (const step of [64, 8, 1]) {
    while (Width < most && !fits(Width)) Width += step;
    if (step > 1) Width = Math.max(1, Width - step);
  }
  return Math.min(Width, Math.max(1, most));
}

interface Size {
  width: number;
  height: number;
}
/** A picture as large as it is, a dot for each hundredth of an inch; where that is larger than the page, as large as the page allows. */
export function fittedToPage({ width, height }: Size, page: Size): { Width: number; Height: number } {
  const by = Math.min(1, page.width / width, page.height / height);
  return { Width: Math.max(1, Math.round(width * by)), Height: Math.max(1, Math.round(height * by)) };
}
