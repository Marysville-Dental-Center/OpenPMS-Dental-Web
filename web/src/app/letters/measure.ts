// SPDX-License-Identifier: AGPL-3.0-or-later
// How much room a text takes on paper, before it is there: for a name that must fit a label, and a letter that must fit its page.
import { type Filled, grown, isText, type SheetField } from "../sheets/drawing";

/** How wide a text is, in hundredths of an inch. */
export type Measure = (text: string, look: { size: number; isBold: boolean; font: string }) => number;

let paper: CanvasRenderingContext2D | null | undefined;
/** As the browser will write it. */
export const measured: Measure = (text, { size, isBold, font }) => {
  paper ??= document.createElement("canvas").getContext("2d");
  if (!paper) return 0;
  paper.font = `${isBold ? "700 " : ""}${size}pt "${font}", Arial, sans-serif`;
  return (paper.measureText(text).width / 96) * 100;
};

/** So many lines a text takes in its place; a word that is wider than that is broken. */
function linesOf(text: string, width: number, widthOf: (text: string) => number): number {
  let lines = 0;
  for (const line of text.split(/\r?\n/)) {
    lines += 1;
    let now = "";
    for (const word of line.split(/(?<=\s)/)) {
      if (now && widthOf(now + word.trimEnd()) > width) {
        lines += 1;
        now = "";
      }
      now += word;
      lines += Math.max(0, Math.ceil(widthOf(word.trimEnd()) / width) - 1);
    }
  }
  return lines;
}
/** Where the last thing on a sheet ends, in hundredths of an inch, when its texts have grown as they need. */
export function bottomOf({ Sheet, Fields }: Filled, widthOf: Measure): number {
  const heightOf = (field: SheetField): number => {
    const size = field.FontSize || Sheet.FontSize || 9;
    const look = { size, isBold: field.FontIsBold ?? false, font: field.FontName || Sheet.FontName || "Arial" };
    const { FieldValue = "", Width = 0 } = field;
    if (!isText(field) || !FieldValue || Width <= 0) return field.Height ?? 0;
    return (linesOf(FieldValue, Width, (text) => widthOf(text, look)) * size * 1.15 * 100) / 72;
  };
  const shown = Fields.filter((field) => !isText(field) || field.FieldValue?.trim());
  return Math.max(0, ...grown(shown, heightOf).map((field) => (field.YPos ?? 0) + Math.max(field.Height ?? 0, 0)));
}
