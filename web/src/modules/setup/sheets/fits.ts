// SPDX-License-Identifier: AGPL-3.0-or-later
// Fixed texts that are too long for their place, so that nobody sees their end on paper; and fonts that the web server draws with another one. Measured as the paper is
// (app/sheets/measure.ts). That comes with the numbers of all fonts, so it is read only when a list or a panel stands already.
import { useEffect, useState } from "react";
import type { Schemas } from "../../../api/types";
import { useLists } from "../../../app/lists";
import { type Def, isPaper } from "./sheets";

type FieldDef = Schemas["SheetFieldDef"];
type Measure = typeof import("../../../app/sheets/measure");

export interface TooLong {
  /** As it stands in the layout, with its words in brackets. */
  text: string;
  language: string;
  /** So many of its lines aren't on the paper. */
  lines: number;
}

/** `layout`: its font is that of a field without one. */
export function tooLongIn(
  { linesCutOff }: Measure,
  layout: Schemas["SheetDef"],
  fields: readonly FieldDef[],
): readonly TooLong[] {
  return fields.flatMap((field) => {
    if (field.FieldType !== "StaticText" || (field.GrowthBehavior ?? "None") !== "None") return [];
    const text = field.FieldValue ?? "";
    const lines = linesCutOff({
      x: field.XPos ?? 0,
      y: field.YPos ?? 0,
      width: field.Width ?? 0,
      height: field.Height ?? 0,
      growth: "None",
      content: { kind: "text", text, font: fontOf(layout, field), align: field.TextAlign ?? "Left" },
    });
    return lines > 0 ? [{ text, language: field.Language ?? "", lines }] : [];
  });
}

const fontOf = (layout: Schemas["SheetDef"], field: FieldDef) => ({
  family: field.FontName || layout.FontName || "Arial",
  size: field.FontSize || layout.FontSize || 9,
  isBold: field.FontIsBold ?? false,
});

const isWritten = ({ FieldType }: FieldDef) =>
  FieldType === "StaticText" || FieldType === "OutputText" || FieldType === "InputField";

/** Fonts for which the web server takes the nearest one, as it has neither them nor one that stands in. */
export const unknownFontsIn = (
  { isKnown }: typeof import("../../../app/sheets/letters"),
  layout: Schemas["SheetDef"],
  fields: readonly FieldDef[],
): readonly string[] => [
  ...new Set(
    fields
      .filter(isWritten)
      .map((field) => fontOf(layout, field))
      .filter((font) => !isKnown(font))
      .map(({ family }) => family),
  ),
];

/** What measures, once it is here. Without it nothing is counted, and everything else goes on. */
export function useMeasure() {
  const [tools, setTools] = useState<{
    measure: Measure;
    letters: typeof import("../../../app/sheets/letters");
  } | null>(null);
  useEffect(() => {
    let isHere = true;
    Promise.all([import("../../../app/sheets/measure"), import("../../../app/sheets/letters")]).then(
      ([measure, letters]) => isHere && setTools({ measure, letters }),
      () => {},
    );
    return () => {
      isHere = false;
    };
  }, []);
  return tools;
}

/** For each layout how many texts don't fit: of those that are too long by this, and of no others. */
export type TooLongCounts = ReadonlyMap<number, number>;

/** Shows nothing. It stands below a list that is there already, reads the fields of all layouts, and tells what it has counted. */
export function CountTooLong({
  defs,
  onCounted,
}: {
  defs: readonly Def[];
  onCounted: (counts: TooLongCounts) => void;
}) {
  const tools = useMeasure();
  const fields = useLists("SheetFieldDefs").lists?.SheetFieldDefs;
  useEffect(() => {
    if (!tools || !fields) return;
    const byLayout = new Map<number | null, FieldDef[]>();
    for (const field of fields) {
      const own = byLayout.get(field.SheetDefNum);
      if (own) own.push(field);
      else byLayout.set(field.SheetDefNum, [field]);
    }
    const counts = new Map<number, number>();
    for (const def of defs) {
      const count = isPaper(def.SheetType)
        ? tooLongIn(tools.measure, def, byLayout.get(def.SheetDefNum) ?? []).length
        : 0;
      if (count > 0) counts.set(def.SheetDefNum, count);
    }
    onCounted(counts);
  }, [tools, fields, defs, onCounted]);
  return null;
}
