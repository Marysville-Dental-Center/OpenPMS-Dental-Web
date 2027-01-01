// SPDX-License-Identifier: AGPL-3.0-or-later
// A text on an image while somebody writes or changes it: what stands in its fields, and what becomes of it. After the Windows app
// (FrmImageDrawEdit, ImageDrawFontSizeSync; ControlImageDisplay.cs, panelMain_MouseDown).
import type { Point, Size } from "../../../ui/image-viewer/geometry";
import {
  type Draft,
  type Drawing,
  drawTextOf,
  fontSizeOf,
  isClear,
  newFontSize,
  type Sheet,
  whyNoText,
  wordsOf,
  written,
} from "../changes/drawings";

export interface TextEdit {
  /** As it was when it was opened. None: a new one. */
  of: Drawing | undefined;
  /** How large the picture was shown then. */
  zoom: number;
  text: string;
  x: string;
  y: string;
  /** In points of the picture, and as it looks on the screen. */
  actual: string;
  apparent: string;
  color: number;
  ground: number;
}

/** The smallest and the largest in which one is drawn. */
const [SMALLEST, LARGEST] = [1, 100];
export const rounded = (size: number): string => String(Math.round(size * 100) / 100);
const numberOf = (text: string): number => (text.trim() === "" ? Number.NaN : Number(text.trim()));
const sizes = (actual: number, zoom: number) => ({ actual: rounded(actual), apparent: rounded(actual * zoom) });
const place = ({ x, y }: Point) => ({ x: String(Math.trunc(x)), y: String(Math.trunc(y)) });

export const begun = (at: Point, zoom: number, { color, ground }: Pick<Sheet, "color" | "ground">): TextEdit => ({
  ...{ of: undefined, zoom, text: "", color, ground },
  ...place(at),
  ...sizes(Math.min(Math.max(newFontSize(zoom), SMALLEST), LARGEST), zoom),
});
export function opened(of: Drawing, zoom: number): TextEdit {
  const words = wordsOf(of);
  const colors = { color: of.ColorDraw ?? 0, ground: of.ColorBack ?? 0 };
  return { of, zoom, text: words.text, ...colors, ...place(words), ...sizes(fontSizeOf(of), zoom) };
}

/** What is typed in one of the two sizes goes to the other, once it is a size. */
export function sized(edit: TextEdit, of: "actual" | "apparent", text: string): TextEdit {
  const number = numberOf(text);
  const other = of === "actual" ? "apparent" : "actual";
  const isSize = number > 0 && Number.isFinite(number);
  const size = of === "actual" ? number * edit.zoom : number / edit.zoom;
  return { ...edit, [of]: text, ...(isSize && { [other]: rounded(size) }) };
}
export const placedAt = (edit: TextEdit, { x, y }: Point, { width, height }: Size): TextEdit => ({
  ...edit,
  ...place({ x: Math.min(Math.max(x, 0), width), y: Math.min(Math.max(y, 0), height) }),
});
export const placeOf = ({ x, y }: TextEdit): Point => ({ x: numberOf(x) || 0, y: numberOf(y) || 0 });

export type TextFaults = Partial<Record<"text" | "x" | "y" | "actual", string>>;
export function faultsOf(edit: TextEdit, { width, height }: Size): TextFaults {
  const faults: TextFaults = {};
  // The words of a finding aren't the person's.
  const why = edit.of?.Finding ? null : whyNoText({ ...placeOf(edit), text: edit.text });
  if (why) faults.text = why;
  const isBetween = (text: string, least: number, most: number) => numberOf(text) >= least && numberOf(text) <= most;
  for (const [name, most] of [["x", Math.floor(width)] as const, ["y", Math.floor(height)] as const])
    if (!(isBetween(edit[name], 0, most) && Number.isInteger(numberOf(edit[name]))))
      faults[name] = `A whole number from 0 to ${most}.`;
  if (!edit.of?.Finding && !isBetween(edit.actual, SMALLEST, LARGEST))
    faults.actual = `A number from ${SMALLEST} to ${LARGEST}.`;
  return faults;
}

/** Only what is different now. */
function changesOf(edit: TextEdit, of: Drawing): Partial<Drawing> {
  const before = opened(of, edit.zoom);
  const isMoved = edit.x !== before.x || edit.y !== before.y || edit.text !== before.text;
  return {
    ...(isMoved && { DrawText: drawTextOf({ ...placeOf(edit), text: edit.text }) }),
    ...(edit.actual !== before.actual && { FontSize: numberOf(edit.actual) }),
    ...(edit.color !== before.color && { ColorDraw: edit.color }),
    ...(edit.ground !== before.ground && { ColorBack: edit.ground }),
  };
}
/** Null: there is nothing to save. */
export function draftOf(edit: TextEdit, sheet: Sheet): Draft | null {
  const { of, color, ground } = edit;
  if (!of) return written({ ...placeOf(edit), text: edit.text }, numberOf(edit.actual), { ...sheet, color, ground });
  const to = changesOf(edit, of);
  return Object.keys(to).length > 0 ? { change: of, to } : null;
}
export const isTyped = (edit: TextEdit): boolean =>
  edit.of ? Object.keys(changesOf(edit, edit.of)).length > 0 : edit.text.trim() !== "";

/** The stored text is another one by now. What nobody has touched here follows it. `isClash`: both have changed the same. */
export function against(edit: TextEdit, stored: Drawing): { edit: TextEdit; isClash: boolean } {
  if (!edit.of) return { edit, isClash: false };
  const [before, now] = [opened(edit.of, edit.zoom), opened(stored, edit.zoom)];
  const next = { ...edit, of: stored };
  let isClash = false;
  const fields = ["text", "x", "y", "actual", "apparent", "color", "ground"] as const;
  for (const field of fields) {
    if (now[field] === before[field]) continue;
    if (edit[field] === before[field]) Object.assign(next, { [field]: now[field] });
    else if (edit[field] !== now[field]) isClash = true;
  }
  return { edit: next, isClash };
}

/** How it looks while it is written. What is no number yet leaves it as it was. */
export function previewOf(edit: TextEdit): Partial<Drawing> {
  const size = numberOf(edit.actual);
  return {
    DrawType: "Text",
    DrawText: drawTextOf({ ...placeOf(edit), text: edit.text }),
    FontSize: size > 0 ? size : newFontSize(edit.zoom),
    ColorDraw: edit.color,
    ColorBack: edit.ground,
  };
}
export const groundShown = (ground: number): number => (isClear(ground) ? -1 : ground);
