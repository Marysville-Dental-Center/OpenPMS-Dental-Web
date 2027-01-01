// SPDX-License-Identifier: AGPL-3.0-or-later
// Two fields on each other print on each other. One may want it, so nothing is refused: both are marked, and it is said before one saves.
import type { OnPage } from "../../../../app/sheets/measure";
import { changesOf, type Def, type Draft, type FieldDef, type Item, type Whole } from "./draft";
import { drawnAlone, growthOf } from "./placed";
import { type Box, boxOf, overlap } from "./places";

/** What leaves something on the paper. Lines, frames and the practice's pictures are often behind or around other things. */
const printing: readonly FieldDef["FieldType"][] = [
  "StaticText",
  "OutputText",
  "InputField",
  "CheckBox",
  "ComboBox",
  "SigBox",
  "SigBoxPractice",
  "PatImage",
  "Special",
  "Grid",
  "ScreenChart",
];
/** What makes another place of it. */
const ofPlace = [
  "XPos",
  "YPos",
  "Width",
  "Height",
  "FieldValue",
  "FontName",
  "FontSize",
  "FontIsBold",
  "TextAlign",
] as const;
/** So far they may go into each other: letters don't fill their line. */
const little = 3;

/** Where the letters of a fixed text stand. Its place is often much wider than they are. */
function lettersOf({ pieces, letters }: OnPage<string>, field: FieldDef): Box | null {
  const some = pieces.filter(({ text }) => text.trim() !== "");
  if (some.length === 0 || !letters) return null;
  const bottom = Math.max(...some.map(({ baseline }) => baseline)) + letters.size / 4;
  const foot = (field.YPos ?? 0) + (field.Height ?? 0);
  return {
    left: Math.min(...some.map(({ x }) => x)),
    top: Math.min(...some.map(({ baseline }) => baseline)) - letters.size * 0.75,
    right: Math.max(...some.map(({ x, width }) => x + width)),
    bottom: growthOf(field) === "None" ? Math.min(bottom, foot) : bottom,
  };
}
function inkOf(def: Def, field: FieldDef): Box | null {
  if (!printing.includes(field.FieldType)) return null;
  if (field.FieldType !== "StaticText") return boxOf(field);
  const drawn = drawnAlone(def, field);
  // What can't be measured counts as its whole place.
  return drawn ? lettersOf(drawn, field) : boxOf(field);
}
const smaller = ({ left, top, right, bottom }: Box): Box => ({
  left: left + little / 2,
  top: top + little / 2,
  right: right - little / 2,
  bottom: bottom - little / 2,
});

/** Pairs on each other, of which somebody has just placed one: what has stood so for years is known. */
export function lyingOn(def: Def, items: readonly Item[], base: Whole | null): readonly (readonly [Item, Item])[] {
  const before = new Map((base?.Fields ?? []).map((field) => [field.SheetFieldDefNum, field]));
  const isPlaced = ({ field }: Item) => {
    const was = before.get(field.SheetFieldDefNum);
    const changes = was && changesOf(was, field);
    return !changes || ofPlace.some((name) => name in changes);
  };
  const inks = items.flatMap((item) => {
    const box = inkOf(def, item.field);
    return box ? [{ item, box: smaller(box), isPlaced: isPlaced(item) }] : [];
  });
  return inks.flatMap((one, at) =>
    inks
      .slice(at + 1)
      .filter(
        (other) =>
          (one.isPlaced || other.isPlaced) &&
          (one.item.field.Language ?? "") === (other.item.field.Language ?? "") &&
          overlap(one.box, other.box),
      )
      .map((other) => [one.item, other.item] as const),
  );
}

const isBarcode = ({ FieldType, FieldName }: FieldDef): boolean =>
  FieldType === "Special" && FieldName === "StatementInserterBarcode";
/**
 * What touches the barcode of a statement, by which a machine fills the envelopes: here lines, frames and pictures count too, and the whole place of a
 * text, as in the Windows app (`GetOverlappingFields`).
 */
export function aroundBarcode({ def, items }: Draft): readonly Item[] {
  if (def.SheetType !== "Statement") return [];
  const language = ({ field }: Item) => field.Language ?? "";
  const codes = items.filter(({ field }) => isBarcode(field) && (field.Width ?? 0) > 0 && (field.Height ?? 0) > 0);
  // A line has no height or no width, and lies on it all the same.
  const filled = ({ left, top, right, bottom }: Box): Box => ({
    left,
    top,
    right: Math.max(right, left + 1),
    bottom: Math.max(bottom, top + 1),
  });
  return items.filter(
    (one) =>
      !isBarcode(one.field) &&
      one.field.FieldType !== "Parameter" &&
      codes.some((code) => language(code) === language(one) && overlap(boxOf(code.field), filled(boxOf(one.field)))),
  );
}
