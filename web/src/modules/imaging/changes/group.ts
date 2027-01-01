// SPDX-License-Identifier: AGPL-3.0-or-later
// Single images go together into a new mount: which slot each gets, and what the mount is called. After the Windows app's MountRegroup.cs
// (GetGroupRefusal, GetGridColumnsDefault, PlanGridItems, PlanOrder, IsByTeethDefault, GetGroupCategory, GetGroupDate) and FrmMountGroup.xaml.cs
// (Move). The API makes the mount and decides by itself what an image takes from its slot.
import type { Schemas } from "../../../api/types";
import type { Day } from "../../../ui/dates";
import { roundHalfToEven, type Size } from "../layout";

type Shown = Schemas["DocumentShown"];
type Slot = Schemas["MountItemDef"];

/** Images by their number, slot by slot; null is an empty slot. Behind the last slot come those that stand beside the mount. */
export type Order = readonly (number | null)[];

/** Two images side by side, four as two by two, six as three by two. */
export const columnsFor = (count: number): number => Math.max(1, Math.ceil(Math.sqrt(count)));

/** The longest side of a slot in a grid, in pixels. */
const LONGEST = 2000;

/** Each slot as large as the largest image, as it lies after its turn. */
export function gridOf(sizes: readonly Size[], columns: number): { mount: Size; slots: Slot[] } {
  const count = Math.max(1, sizes.length);
  const across = Math.max(1, Math.min(columns, count));
  const largest = {
    width: Math.max(1, ...sizes.map((one) => one.width)),
    height: Math.max(1, ...sizes.map((one) => one.height)),
  };
  const scale = Math.min(1, LONGEST / Math.max(largest.width, largest.height));
  const width = Math.max(1, roundHalfToEven(largest.width * scale));
  const height = Math.max(1, roundHalfToEven(largest.height * scale));
  return {
    mount: { width: across * width, height: Math.ceil(count / across) * height },
    slots: Array.from({ length: count }, (_, at) => ({
      ItemOrder: at + 1,
      Xpos: (at % across) * width,
      Ypos: Math.floor(at / across) * height,
      Width: width,
      Height: height,
      ToothNumbers: "",
    })),
  };
}
/** Only a quarter turn exchanges the two. */
export function turned({ width, height }: Size, degrees = 0): Size {
  const turn = ((Math.trunc(roundHalfToEven(degrees)) % 360) + 360) % 360;
  return turn === 90 || turn === 270 ? { width: height, height: width } : { width, height };
}

/** "3-5,A" are 3, 4, 5 and A. */
function teethIn(stored = ""): string[] {
  const teeth = stored
    .split(",")
    .map((one) => one.trim())
    .filter(Boolean)
    .flatMap((one) => {
      const [, from, to] = /^(\d+)-(\d+)$/.exec(one) ?? [];
      const [first, last] = [Number(from), Number(to)];
      if (!from || !to || first > last || last - first > 32) return [one];
      return Array.from({ length: last - first + 1 }, (_, at) => String(first + at));
    });
  return [...new Set(teeth)];
}
export const isByTeeth = (images: readonly Shown[], slots: readonly Slot[]): boolean =>
  slots.some((slot) => teethIn(slot.ToothNumbers).length > 0) &&
  images.some(({ Document }) => teethIn(Document.ToothNumbers).length > 0);

/**
 * By teeth each image goes to the first free slot that has its first tooth. What is left, and by date all of them, fills the free slots from
 * the oldest on. More than there are slots stand beside the mount.
 */
export function orderOf(images: readonly Shown[], slots: readonly Slot[], by: "teeth" | "date"): Order {
  const order: (number | null)[] = slots.map(() => null);
  let left = [...images];
  if (by === "teeth")
    left = left.filter(({ Document }) => {
      const [first] = teethIn(Document.ToothNumbers);
      const at = slots.findIndex((slot, index) => {
        return first !== undefined && order[index] === null && teethIn(slot.ToothNumbers).includes(first);
      });
      if (at >= 0) order[at] = Document.DocNum ?? 0;
      return at < 0;
    });
  const taken = ({ Document }: Shown) => Date.parse(Document.DateCreated ?? "") || 0;
  const byDate = left.sort((one, other) => taken(one) - taken(other)).map(({ Document }) => Document.DocNum ?? 0);
  return [...order.map((one) => one ?? byDate.shift() ?? null), ...byDate];
}

/** No gaps beside the mount, where there are no slots. */
const tidy = (order: Order, slots: number): Order => [
  ...order.slice(0, slots),
  ...order.slice(slots).filter((one) => one !== null),
];
/** The two change places. One further than the last is the place beside the mount. */
export function moved(order: Order, from: number, to: number, slots: number): Order {
  const next: (number | null)[] = [...order];
  next[from] = order[to] ?? null;
  next[to] = order[from] ?? null;
  return tidy(next, slots);
}

/** That of the images when they share one, else the layout's, else the first. A hidden one gets nothing new. */
export function categoryFor(images: readonly Shown[], layout: number | null, open: readonly number[]): number | null {
  const [own, ...more] = [...new Set(images.map(({ Document }) => Document.DocCategory ?? 0))];
  const wanted = own && more.length === 0 && open.includes(own) ? own : layout;
  return wanted && open.includes(wanted) ? wanted : (open[0] ?? null);
}

/** The mount stands in the list where its oldest image did. An image without a date has none to give; null when none has one. */
export const dateFor = (images: readonly Shown[]): string | null =>
  images
    .flatMap(({ Document }) => Document.DateCreated ?? [])
    .sort((one, other) => Date.parse(one) - Date.parse(other))[0] ?? null;
/** What stands in the field at first. */
export const dayFor = (images: readonly Shown[], today: Day): Day => dateFor(images)?.slice(0, 10) ?? today;
