// SPDX-License-Identifier: AGPL-3.0-or-later
// Drawings and free texts on the tooth chart, as they are stored: points and the place of a text in a space of 410 by 307, whatever the size of
// the chart (ToothInitial in the Windows app).
import type { Schemas } from "../../../api/types";
import { fromArgb } from "../../../ui/colors";
import type { Lists } from "../lists";

export type Mark = Schemas["ToothInitial"];
/** #rrggbb */
export type Color = `#${string}`;
export interface Place {
  x: number;
  y: number;
}

export type Tool = "pointer" | "pen" | "eraser" | "color" | "moveText";
/** In the old order, with the old names. */
export const tools: readonly (readonly [Tool, string])[] = [
  ["pointer", "Pointer"],
  ["pen", "Pen"],
  ["eraser", "Eraser"],
  ["color", "Change Color"],
  ["moveText", "Move Text"],
];

export const toArgb = (color: Color): number => 0xff00_0000 | Number.parseInt(color.slice(1), 16) | 0;

export const segmentOf = (points: readonly Place[]): string => points.map(({ x, y }) => `${x},${y}`).join(";");

/** Only the first semicolon parts the place from the words, so these may have some too. Line breaks can't be stored. */
export const drawTextOf = ({ x, y }: Place, text: string): string => `${x},${y};${text.replace(/\s+/g, " ").trim()}`;

export interface Text {
  id: number;
  text: string;
  at: Place;
}

export const textsOf = (marks: readonly Mark[]): readonly Text[] =>
  marks.flatMap(({ ToothInitialNum: id, InitialType, DrawText = "" }) => {
    const cut = DrawText.indexOf(";");
    if (InitialType !== "Text" || id === undefined || cut < 0) return [];
    const [x = 0, y = 0] = DrawText.slice(0, cut).split(",").map(Number);
    return [{ id, text: DrawText.slice(cut + 1), at: { x: x || 0, y: y || 0 } }];
  });

export const black: Color = "#000000";
/** Their places among the practice's colors of the tooth chart: dark ones, and the light ones behind them. */
const names = ["TreatPlan", "Complete", "ExstCurProv", "ExstOther", "Referred"] as const;

export interface Pair {
  name: string;
  dark: Color;
  light: Color;
}

export function pairsOf(lists: Pick<Lists, "defsOf">): readonly Pair[] {
  const colors = lists.defsOf("ChartGraphicColors");
  const at = (place: number) => (fromArgb(colors[place]?.ItemColor ?? 0) ?? black) as Color;
  return names.map((name, place) => ({ name, dark: at(place), light: at(place + names.length) }));
}

/** By arrow keys: as far as a text goes with one press. */
const step = 5;
const ways: Readonly<Record<string, Place>> = {
  ArrowLeft: { x: -step, y: 0 },
  ArrowRight: { x: step, y: 0 },
  ArrowUp: { x: 0, y: -step },
  ArrowDown: { x: 0, y: step },
};
export function movedByKey({ x, y }: Place, key: string): Place | null {
  const way = ways[key];
  if (!way) return null;
  const within = (value: number, most: number) => Math.min(Math.max(Math.round(value), 0), most);
  return { x: within(x + way.x, 410), y: within(y + way.y, 307) };
}
