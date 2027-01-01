// SPDX-License-Identifier: AGPL-3.0-or-later
// How much room a layout's pages have, and where they end. No rule of this stands here: app/sheets/measure.ts is asked, which makes the pages of the
// print. So the editor and the paper can't come to say different things.
import { isOnePageKind } from "../../../../app/sheets/drawing";
import { type Layout, type Placed, pagesOf } from "../../../../app/sheets/measure";
import type { Def, Item } from "./draft";

/** Of one page as one reads it. */
export const pageSize = ({ Width = 0, Height = 0, IsLandscape }: Def): { width: number; height: number } =>
  IsLandscape ? { width: Height, height: Width } : { width: Width, height: Height };
/** Old layouts can have none. */
export const pageCount = ({ PageCount = 1 }: Def): number => Math.max(1, PageCount);

/** One high, as a line without height right at the end of a page is on neither of both. */
const line = (key: string, y: number, height = 1): Placed<string> => ({
  key,
  x: 0,
  y,
  width: 1,
  height,
  growth: "None",
  content: { kind: "line" },
});
const layoutOf = (def: Def, ...fields: readonly Placed<string>[]): Layout<string> => ({
  ...pageSize(def),
  isOnePage: isOnePageKind(def.SheetType),
  fields,
});

/** So many pages print makes when the lowest thing ends there. */
export const pagesNeeded = (def: Def, end: number): number => pagesOf(layoutOf(def, line("end", end, 0))).length;

/** The last whole number for which it holds: it holds for `from`, and once it doesn't, it never does again. */
function lastOf(from: number, to: number, holds: (at: number) => boolean): number {
  let [yes, no] = [from, to];
  while (no - yes > 1) {
    const middle = Math.floor((yes + no) / 2);
    if (holds(middle)) yes = middle;
    else no = middle;
  }
  return yes;
}

/** Down to where something may stand on so many pages. A kind that is always one page ends with it. */
export function roomOf(def: Def, pages = pageCount(def)): number {
  const { height } = pageSize(def);
  if (height <= 0 || isOnePageKind(def.SheetType)) return Math.max(0, height);
  return lastOf(0, (pages + 1) * height + 1, (end) => pagesNeeded(def, end) <= pages);
}

/** Where each page ends that another one follows: what begins there is on the next. */
export function pageEnds(def: Def): readonly number[] {
  const pages = pageCount(def);
  if (pages === 1 || isOnePageKind(def.SheetType) || pageSize(def).height <= 0) return [];
  const room = roomOf(def, pages);
  const firstPageOf = (y: number) =>
    pagesOf(layoutOf(def, line("here", y), line("end", room, 0))).findIndex(({ fields }) =>
      fields.some(({ key }) => key === "here"),
    );
  return Array.from({ length: pages - 1 }, (_, at) => lastOf(0, room, (y) => firstPageOf(y) <= at) + 1);
}

/** The lowest foot of all fields, in every language. */
export const lowest = (items: readonly Item[]): number =>
  items.reduce((end, { field: { YPos = 0, Height = 0 } }) => Math.max(end, YPos, YPos + Height), 0);
