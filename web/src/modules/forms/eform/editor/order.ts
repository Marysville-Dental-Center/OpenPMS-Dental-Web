// SPDX-License-Identifier: AGPL-3.0-or-later
// Where the fields of an eForm stand: after each other, in rows and on pages. Each move gives the whole list anew. Whether a field stands beside the
// one before it is a mark of its own (`IsHorizStacking`), which is changed only where a row would fall apart or grow without it.
import { canShare, minor } from "../rules";
import type { Item } from "./draft";

/** `start`: the page break with which it begins, but for the first. */
export interface Sheet {
  start: Item | null;
  rows: readonly (readonly Item[])[];
}
const isBreak = ({ field }: Item) => field.FieldType === "PageBreak";
export const mayShare = ({ field }: Item): boolean =>
  field.FieldType !== undefined && canShare.includes(field.FieldType);
const isBeside = (item: Item, before: Item | undefined): boolean =>
  before !== undefined && Boolean(item.field.IsHorizStacking) && mayShare(item) && mayShare(before);

export function sheetsOf(items: readonly Item[]): readonly Sheet[] {
  let rows: Item[][] = [];
  const sheets: Sheet[] = [{ start: null, rows }];
  let before: Item | undefined;
  for (const item of items) {
    if (isBreak(item)) {
      rows = [];
      sheets.push({ start: item, rows });
    } else if (isBeside(item, before)) rows.at(-1)?.push(item);
    else rows.push([item]);
    before = item;
  }
  return sheets;
}

/** The list for these rows. A mark is set or taken away only where the rows would be others with the one that is there. */
export function listOf(sheets: readonly Sheet[]): readonly Item[] {
  const items: Item[] = [];
  for (const { start, rows } of sheets) {
    if (start) items.push(start);
    for (const row of rows)
      row.forEach((item, at) => {
        const should = at > 0;
        const is = isBeside(item, items.at(-1));
        items.push(
          is === should ? item : { key: item.key, field: { ...item.field, IsHorizStacking: should && mayShare(item) } },
        );
      });
  }
  return items;
}

/** What is left of the rows when these are taken out. A page break goes only when it is named itself. */
function takenOut(sheets: readonly Sheet[], keys: ReadonlySet<string>): readonly Sheet[] {
  return sheets.map(({ start, rows }) => ({
    start,
    rows: rows.map((row) => row.filter(({ key }) => !keys.has(key))),
  }));
}
/** Rows of which nothing is left go. */
const tidy = (sheets: readonly Sheet[]): readonly Item[] =>
  listOf(sheets.map(({ start, rows }) => ({ start, rows: rows.filter((row) => row.length > 0) })));

/** The chosen ones in their rows, without page breaks. */
const chosenRows = (sheets: readonly Sheet[], keys: ReadonlySet<string>): readonly (readonly Item[])[] =>
  sheets
    .flatMap(({ rows }) => rows)
    .map((row) => row.filter(({ key }) => keys.has(key)))
    .filter((row) => row.length > 0);

interface Place {
  sheet: number;
  row: number;
}
function placesOf(sheets: readonly Sheet[], keys: ReadonlySet<string>): readonly Place[] {
  return sheets.flatMap(({ rows }, sheet) =>
    rows.flatMap((row, at) => (row.some(({ key }) => keys.has(key)) ? [{ sheet, row: at }] : [])),
  );
}

export type Way = "up" | "down" | "beside" | "apart" | "pageUp" | "pageDown";

/** One move of what is chosen, or why it can't be done. */
export function movedBy(
  items: readonly Item[],
  keys: ReadonlySet<string>,
  way: Way,
): { items: readonly Item[] } | { why: string } {
  const sheets = sheetsOf(items);
  const places = placesOf(sheets, keys);
  const [first, last] = [places[0], places.at(-1)];
  if (!first || !last) return { why: "Choose a field first. A page break moves with what stands around it." };
  const block = chosenRows(sheets, keys);
  const rest = takenOut(sheets, keys).map((sheet) => ({ start: sheet.start, rows: [...sheet.rows] }));
  const isWhole = places.every(({ sheet, row }) => sheets[sheet]?.rows[row]?.every(({ key }) => keys.has(key)));
  const put = (sheet: number, row: number, what = block) => {
    rest[sheet]?.rows.splice(row, 0, ...what.map((one) => [...one]));
    return { items: tidy(rest) };
  };
  if (way === "up") {
    // Out of a row that stays, it goes above that row; else above the one before.
    if (!isWhole) return put(first.sheet, first.row);
    if (first.row > 0) return put(first.sheet, first.row - 1);
    if (first.sheet === 0) return { why: "It stands at the top already." };
    return put(first.sheet - 1, rest[first.sheet - 1]?.rows.length ?? 0);
  }
  if (way === "down") {
    if (!isWhole) return put(last.sheet, last.row + 1);
    if (last.row + 1 < (sheets[last.sheet]?.rows.length ?? 0)) return put(last.sheet, last.row + 2);
    if (last.sheet + 1 >= sheets.length) return { why: "It stands at the end already." };
    return put(last.sheet + 1, 0);
  }
  if (way === "pageUp") {
    if (first.sheet === 0) return { why: "It is on the first page already." };
    return put(first.sheet - 1, rest[first.sheet - 1]?.rows.length ?? 0);
  }
  if (way === "pageDown") {
    if (last.sheet + 1 >= sheets.length) return { why: "It is on the last page already." };
    return put(last.sheet + 1, 0);
  }
  const all = block.flat();
  if (way === "apart") {
    if (!places.some(({ sheet, row }) => (sheets[sheet]?.rows[row]?.length ?? 0) > 1))
      return { why: "It has a row of its own already." };
    return put(
      last.sheet,
      last.row + 1,
      all.map((one) => [one]),
    );
  }
  // Beside the row above, or beside what stands before it in the same row and isn't chosen.
  const host =
    (isWhole ? first.row - 1 : first.row) < 0
      ? undefined
      : rest[first.sheet]?.rows[isWhole ? first.row - 1 : first.row];
  if (!host || host.length === 0) return { why: "Nothing stands above it on this page." };
  if (![...all, ...host].every(mayShare)) return { why: "Lists, signatures and insurance have a row of their own." };
  if (!isWhole) return { why: "It stands beside another one already." };
  rest[first.sheet]?.rows.splice(first.row - 1, 1, [...host, ...all]);
  return { items: tidy(rest) };
}

export type Side = "above" | "below" | "left" | "right";
/** Dropped at a field: above or below its row, or beside it. Nothing when it can't stand there. */
export function dropped(
  items: readonly Item[],
  keys: ReadonlySet<string>,
  at: string,
  side: Side,
): readonly Item[] | null {
  if (keys.has(at)) return null;
  const sheets = sheetsOf(items);
  const block = chosenRows(sheets, keys);
  const all = block.flat();
  if (all.length === 0) return null;
  const rest = takenOut(sheets, keys).map((sheet) => ({ start: sheet.start, rows: [...sheet.rows] }));
  for (const { start, rows } of rest) {
    if (start?.key === at) {
      // At the line between two pages: at the beginning of the new one.
      rows.unshift(...block.map((one) => [...one]));
      return tidy(rest);
    }
    const row = rows.findIndex((one) => one.some(({ key }) => key === at));
    const host = rows[row];
    if (!host) continue;
    if (side === "above" || side === "below")
      rows.splice(side === "above" ? row : row + 1, 0, ...block.map((one) => [...one]));
    else {
      if (![...all, ...host].every(mayShare)) return null;
      const place = host.findIndex(({ key }) => key === at) + (side === "right" ? 1 : 0);
      rows.splice(row, 1, [...host.slice(0, place), ...all, ...host.slice(place)]);
    }
    return tidy(rest);
  }
  return null;
}

/** Without these. What stood beside one that goes keeps its row, and begins it where that one did. Two pages become one without their break. */
export function without(items: readonly Item[], keys: ReadonlySet<string>): readonly Item[] {
  const sheets: { start: Item | null; rows: (readonly Item[])[] }[] = [];
  for (const { start, rows } of takenOut(sheetsOf(items), keys)) {
    const last = sheets.at(-1);
    if (last && start && keys.has(start.key)) last.rows.push(...rows);
    else sheets.push({ start, rows: [...rows] });
  }
  return tidy(sheets);
}

/** Behind the last of `behind`, in rows as they were; at the end of the last page without one. */
export function withPasted(
  items: readonly Item[],
  behind: ReadonlySet<string>,
  pasted: readonly Item[],
): readonly Item[] {
  const sheets = sheetsOf(items).map(({ start, rows }) => ({ start, rows: [...rows] }));
  const last = placesOf(sheets, behind).at(-1);
  const sheet = last ? last.sheet : sheets.length - 1;
  const row = last ? last.row + 1 : (sheets[sheet]?.rows.length ?? 0);
  // With a page break among them: what stood below goes on the last of their pages.
  const [first, ...others] = sheetsOf(pasted);
  const target = sheets[sheet];
  if (!first || !target) return items;
  const below = target.rows.splice(row);
  target.rows.push(...first.rows);
  sheets.splice(sheet + 1, 0, ...others.map(({ start, rows }) => ({ start, rows: [...rows] })));
  sheets[sheet + others.length]?.rows.push(...below);
  return tidy(sheets);
}

/** The label by which a condition names a field. */
export const labelOf = ({ field }: Item): string => (field.ValueLabel ?? "").slice(0, 255);
export const isForMinor = ({ field }: Item): boolean => field.ConditionalParent === minor;
