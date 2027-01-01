// SPDX-License-Identifier: AGPL-3.0-or-later
// Where fields stand and how large they are: moving, sizing, lining up, copying. Whole numbers of hundredths of an inch. Each answers with a new draft and
// changes nothing of the old one, so that every one of them is a step that can be undone.
import type { Draft, FieldDef, Item } from "./draft";
import { isFieldKnown } from "./rules";

// ---- Which ----------------------------------------------------------------------------------------------------------------------------

/** What nobody knows here isn't moved by hand or key. It has its numbers, for who wants it. */
export const isMovable = ({ FieldType }: FieldDef): boolean => isFieldKnown(FieldType);
export const isLine = ({ FieldType }: FieldDef): boolean => FieldType === "Line";
const withSize: readonly FieldDef["FieldType"][] = [
  "StaticText",
  "OutputText",
  "InputField",
  "CheckBox",
  "ComboBox",
  "Image",
  "PatImage",
  "Line",
  "Rectangle",
  "SigBox",
  "SigBoxPractice",
];
/** Tables, the charts of a screening and the tooth chart's legend have the size that the program gives them. */
export const isSizable = ({ FieldType, FieldName }: FieldDef): boolean =>
  withSize.includes(FieldType) ||
  (FieldType === "Special" && FieldName !== "toothChartLegend") ||
  // The appointments on a dashboard are no table of a paper: they have the room that one gives them.
  (FieldType === "Grid" && FieldName === "ApptsGrid");

/** From top to bottom, and from left to right in a row: as one goes through them with Tab, and as they stand in the list. */
export const inReadingOrder = (items: readonly Item[]): readonly Item[] =>
  [...items].sort(
    ({ field: one }, { field: other }) => (one.YPos ?? 0) - (other.YPos ?? 0) || (one.XPos ?? 0) - (other.XPos ?? 0),
  );

// ---- Boxes ----------------------------------------------------------------------------------------------------------------------------

export interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}
/** A line can go up or to the left. */
export function boxOf({ XPos = 0, YPos = 0, Width = 0, Height = 0 }: FieldDef): Box {
  return {
    left: Math.min(XPos, XPos + Width),
    top: Math.min(YPos, YPos + Height),
    right: Math.max(XPos, XPos + Width),
    bottom: Math.max(YPos, YPos + Height),
  };
}
export const around = (boxes: readonly Box[]): Box => ({
  left: Math.min(...boxes.map(({ left }) => left)),
  top: Math.min(...boxes.map(({ top }) => top)),
  right: Math.max(...boxes.map(({ right }) => right)),
  bottom: Math.max(...boxes.map(({ bottom }) => bottom)),
});
export const overlap = (one: Box, other: Box): boolean =>
  one.left < other.right && other.left < one.right && one.top < other.bottom && other.top < one.bottom;
const isInside = (one: Box, other: Box): boolean =>
  one.left >= other.left && one.right <= other.right && one.top >= other.top && one.bottom <= other.bottom;
/** Also for a line, whose box has no height or no width. */
const meets = (one: Box, other: Box): boolean =>
  one.left <= other.right && other.left <= one.right && one.top <= other.bottom && other.top <= one.bottom;

/** What a frame that is drawn with the mouse takes. One that is drawn within a hollow frame doesn't mean that one, and pictures aren't taken. */
export const inBand = (items: readonly Item[], band: Box): readonly string[] =>
  items
    .filter(({ field }) => {
      const box = boxOf(field);
      if (!isMovable(field) || field.FieldType === "Image") return false;
      return meets(box, band) && !(field.FieldType === "Rectangle" && isInside(band, box));
    })
    .map(({ key }) => key);

// ---- Moving ---------------------------------------------------------------------------------------------------------------------------

/** Width and height of where something may stand. */
export interface Desk {
  width: number;
  height: number;
}
const between = (value: number, least: number, most: number) => Math.min(Math.max(value, least), most);
/** So far it can go without leaving the paper. What stands outside already can only come back. */
export const withinDesk = (box: Box, { width, height }: Desk, dx: number, dy: number): readonly [number, number] => [
  between(dx, Math.min(0, -box.left), Math.max(0, width - box.right)),
  between(dy, Math.min(0, -box.top), Math.max(0, height - box.bottom)),
];

const changed = (draft: Draft, keys: ReadonlySet<string>, to: (field: FieldDef) => FieldDef): Draft => ({
  ...draft,
  items: draft.items.map((item) => (keys.has(item.key) ? { key: item.key, field: to(item.field) } : item)),
});
/** All of them by the same, as far as all of them can. */
export function moved(draft: Draft, keys: ReadonlySet<string>, desk: Desk, dx: number, dy: number): Draft {
  const own = new Set(draft.items.filter(({ key, field }) => keys.has(key) && isMovable(field)).map(({ key }) => key));
  if (own.size === 0) return draft;
  const box = around(draft.items.filter(({ key }) => own.has(key)).map(({ field }) => boxOf(field)));
  const [x, y] = withinDesk(box, desk, Math.round(dx), Math.round(dy));
  if (x === 0 && y === 0) return draft;
  return changed(draft, own, (field) => ({ ...field, XPos: (field.XPos ?? 0) + x, YPos: (field.YPos ?? 0) + y }));
}

// ---- Sizing ---------------------------------------------------------------------------------------------------------------------------

/** Nothing but a line is made smaller than this by hand. */
export const leastSide = 5;
/** -1: the left or the upper side moves; 1: the right or the lower one; 0: neither. A line has its two ends. */
export interface Handle {
  x: -1 | 0 | 1;
  y: -1 | 0 | 1;
}
export const handlesOf = (field: FieldDef): readonly Handle[] => {
  if (!isSizable(field)) return [];
  if (isLine(field))
    return [
      { x: -1, y: -1 },
      { x: 1, y: 1 },
    ];
  const sides = [-1, 0, 1] as const;
  return sides.flatMap((y) => sides.flatMap((x) => (x === 0 && y === 0 ? [] : [{ x, y }])));
};
/** Where it is drawn. */
export const placeOfHandle = ({ XPos = 0, YPos = 0, Width = 0, Height = 0 }: FieldDef, { x, y }: Handle) => ({
  x: XPos + ((x + 1) / 2) * Width,
  y: YPos + ((y + 1) / 2) * Height,
});

export function resized(field: FieldDef, { x, y }: Handle, byX: number, byY: number, desk: Desk): FieldDef {
  const { XPos = 0, YPos = 0, Width = 0, Height = 0 } = field;
  const [dx, dy] = [Math.round(byX), Math.round(byY)];
  if (isLine(field)) {
    const end = {
      x: between(XPos + (x > 0 ? Width : 0) + dx, 0, desk.width),
      y: between(YPos + (y > 0 ? Height : 0) + dy, 0, desk.height),
    };
    return x > 0
      ? { ...field, Width: end.x - XPos, Height: end.y - YPos }
      : { ...field, XPos: end.x, YPos: end.y, Width: XPos + Width - end.x, Height: YPos + Height - end.y };
  }
  const side = (start: number, length: number, by: number, which: number, most: number): [number, number] => {
    if (which > 0) return [start, between(length + by, leastSide, Math.max(leastSide, length, most - start))];
    if (which === 0) return [start, length];
    const from = between(start + by, Math.min(0, start), start + length - leastSide);
    return [from, start + length - from];
  };
  let [left, wide] = side(XPos, Width, dx, x, desk.width);
  let [top, high] = side(YPos, Height, dy, y, desk.height);
  // A picture keeps its shape at its corners.
  if (field.FieldType === "Image" && x !== 0 && y !== 0 && Width > 0 && Height > 0) {
    // The side on which the hand has gone further says how large it is.
    const [across, down] = [wide / Width, high / Height];
    const scale = Math.abs(across - 1) >= Math.abs(down - 1) ? across : down;
    [wide, high] = [Math.max(1, Math.round(Width * scale)), Math.max(1, Math.round(Height * scale))];
    if (x < 0) left = XPos + Width - wide;
    if (y < 0) top = YPos + Height - high;
  }
  return { ...field, XPos: left, YPos: top, Width: wide, Height: high };
}
export const withSizeOf = (draft: Draft, key: string, handle: Handle, dx: number, dy: number, desk: Desk): Draft =>
  changed(draft, new Set([key]), (field) => resized(field, handle, dx, dy, desk));
/** By keys: each of them so much wider and higher. */
export const sized = (draft: Draft, keys: ReadonlySet<string>, dx: number, dy: number, desk: Desk): Draft =>
  changed(draft, keys, (field) => {
    if (!isSizable(field)) return field;
    // One side by itself, also of a picture; of a line its end.
    const handle: Handle = isLine(field) ? { x: 1, y: 1 } : { x: dx === 0 ? 0 : 1, y: dy === 0 ? 0 : 1 };
    return resized(field, handle, dx, dy, desk);
  });

// ---- Lining up ------------------------------------------------------------------------------------------------------------------------

export type Lining =
  "left" | "center" | "right" | "top" | "middle" | "bottom" | "sameWidth" | "sameHeight" | "spaceAcross" | "spaceDown";

/** Equal distances between them: the first and the last stay. */
function spaced(
  boxes: ReadonlyMap<string, Box>,
  from: "left" | "top",
  to: "right" | "bottom",
): ReadonlyMap<string, number> {
  const inTurn = [...boxes].sort(([, one], [, other]) => one[from] - other[from]);
  const all = around([...boxes.values()]);
  const taken = inTurn.reduce((sum, [, box]) => sum + box[to] - box[from], 0);
  const gap = (all[to] - all[from] - taken) / Math.max(1, inTurn.length - 1);
  let at = all[from];
  return new Map(
    inTurn.map(([key, box]) => {
      const by = Math.round(at) - box[from];
      at += box[to] - box[from] + gap;
      return [key, by];
    }),
  );
}

/** Lines them up, or says why not: two that didn't lie on each other before would afterwards. */
export function linedUp(draft: Draft, keys: ReadonlySet<string>, how: Lining): { draft: Draft } | { why: string } {
  const own = draft.items.filter(({ key, field }) => keys.has(key) && isMovable(field));
  if (own.length < 2) return { why: "Choose two fields or more." };
  const boxes = new Map(own.map(({ key, field }) => [key, boxOf(field)]));
  const all = around([...boxes.values()]);
  const first = own[0]?.field as FieldDef;
  const across = how === "spaceAcross" ? spaced(boxes, "left", "right") : null;
  const down = how === "spaceDown" ? spaced(boxes, "top", "bottom") : null;
  const to = (key: string, field: FieldDef): FieldDef => {
    const box = boxes.get(key) as Box;
    const by = (x: number, y: number) => ({ ...field, XPos: (field.XPos ?? 0) + x, YPos: (field.YPos ?? 0) + y });
    const middle = (from: number, end: number, one: number, other: number) =>
      Math.round((from + end) / 2 - (other - one) / 2) - one;
    switch (how) {
      case "left":
        return by(all.left - box.left, 0);
      case "right":
        return by(all.right - box.right, 0);
      case "center":
        return by(middle(all.left, all.right, box.left, box.right), 0);
      case "top":
        return by(0, all.top - box.top);
      case "bottom":
        return by(0, all.bottom - box.bottom);
      case "middle":
        return by(0, middle(all.top, all.bottom, box.top, box.bottom));
      case "spaceAcross":
        return by(across?.get(key) ?? 0, 0);
      case "spaceDown":
        return by(0, down?.get(key) ?? 0);
      // Of the first one that was there; a line keeps its direction.
      case "sameWidth":
        return isSizable(field) && !isLine(field) ? { ...field, Width: first.Width ?? 0 } : field;
      case "sameHeight":
        return isSizable(field) && !isLine(field) ? { ...field, Height: first.Height ?? 0 } : field;
    }
  };
  const after = own.map(({ key, field }) => ({ key, was: boxOf(field), now: boxOf(to(key, field)) }));
  const isNew = after.some((one, at) =>
    after.slice(at + 1).some((other) => overlap(one.now, other.now) && !overlap(one.was, other.was)),
  );
  if (isNew) return { why: "Two of them would lie on each other." };
  const items = draft.items.map(({ key, field }) => (boxes.has(key) ? { key, field: to(key, field) } : { key, field }));
  return { draft: { ...draft, items } };
}

// ---- Help while one drags ---------------------------------------------------------------------------------------------------------------

export interface Help {
  dx: number;
  dy: number;
  /** The lines to show: where an edge or a middle is at that of another field. */
  across: number | null;
  down: number | null;
}
const linesOf = ({ left, top, right, bottom }: Box) => ({
  x: [left, (left + right) / 2, right],
  y: [top, (top + bottom) / 2, bottom],
});
/** The nearest line of another field within reach, and how much further one has to go to it. */
function nearest(own: readonly number[], others: readonly number[], reach: number): { by: number; at: number } | null {
  let best: { by: number; at: number } | null = null;
  for (const at of others)
    for (const one of own) {
      const by = at - one;
      if (Math.abs(by) <= reach && (!best || Math.abs(by) < Math.abs(best.by))) best = { by, at };
    }
  return best;
}
/** `grid`: 0 for none. What another field gives counts before it. */
export function helped(box: Box, others: readonly Box[], dx: number, dy: number, reach: number, grid: number): Help {
  const now = { left: box.left + dx, right: box.right + dx, top: box.top + dy, bottom: box.bottom + dy };
  const own = linesOf(now);
  const lines = others.map(linesOf);
  const x = nearest(
    own.x,
    lines.flatMap((one) => one.x),
    reach,
  );
  const y = nearest(
    own.y,
    lines.flatMap((one) => one.y),
    reach,
  );
  const toGrid = (at: number) => (grid > 0 ? Math.round(at / grid) * grid - at : 0);
  return {
    dx: dx + (x ? x.by : toGrid(now.left)),
    dy: dy + (y ? y.by : toGrid(now.top)),
    down: x ? x.at : null,
    across: y ? y.at : null,
  };
}

// ---- The same field in other languages ----------------------------------------------------------------------------------------------------

const same = ["FieldType", "FieldName", "FieldValue", "RadioButtonValue", "XPos", "YPos", "Width", "Height"] as const;
/** With those that are the same in another language: by kind, name, value and place. */
export function withMatches({ items }: Draft, keys: ReadonlySet<string>): ReadonlySet<string> {
  const markOf = (field: FieldDef) => JSON.stringify(same.map((name) => field[name] ?? null));
  // Headers for phones have no name and no place, only their words: each language has its own.
  const chosen = items.filter(({ key, field }) => keys.has(key) && field.FieldType !== "MobileHeader");
  const languages = new Map(chosen.map(({ field }) => [markOf(field), field.Language ?? ""]));
  return new Set([
    ...keys,
    ...items
      .filter(({ field }) => {
        const language = languages.get(markOf(field));
        return language !== undefined && language !== (field.Language ?? "");
      })
      .map(({ key }) => key),
  ]);
}

/** Gives the same fields of other languages the place and the size that each of these has after a change. */
export function alsoInOthers(before: Draft, after: Draft, keys: ReadonlySet<string>): Draft {
  const now = new Map(after.items.map(({ key, field }) => [key, field]));
  return [...keys].reduce((draft, key) => {
    const field = now.get(key);
    const others = new Set([...withMatches(before, new Set([key]))].filter((one) => !keys.has(one)));
    if (!field || others.size === 0) return draft;
    const { XPos = 0, YPos = 0, Width = 0, Height = 0 } = field;
    return changed(draft, others, (one) => ({ ...one, XPos, YPos, Width, Height }));
  }, after);
}

// ---- New ones -------------------------------------------------------------------------------------------------------------------------

const fresh = ({ SheetFieldDefNum: _, SheetDefNum: __, ...field }: FieldDef): FieldDef => field;
export const newKey = (): string => `new-${crypto.randomUUID()}`;

/** Copies, each so much further right and down, in the language that shows. Their keys, so that they are the chosen ones. */
export function pasted(
  draft: Draft,
  copied: readonly FieldDef[],
  Language: string,
  desk: Desk,
  by: readonly [number, number],
): { draft: Draft; keys: ReadonlySet<string> } {
  if (copied.length === 0) return { draft, keys: new Set() };
  const [dx, dy] = withinDesk(around(copied.map(boxOf)), desk, Math.round(by[0]), Math.round(by[1]));
  const items = copied.map((field) => ({
    key: newKey(),
    field: { ...fresh(field), Language, XPos: (field.XPos ?? 0) + dx, YPos: (field.YPos ?? 0) + dy },
  }));
  return { draft: { ...draft, items: [...draft.items, ...items] }, keys: new Set(items.map(({ key }) => key)) };
}
export const without = (draft: Draft, keys: ReadonlySet<string>): Draft => ({
  ...draft,
  items: draft.items.filter(({ key }) => !keys.has(key)),
});
export const withChange = (draft: Draft, keys: ReadonlySet<string>, to: Partial<FieldDef>): Draft =>
  changed(draft, keys, (field) => ({ ...field, ...to }));
