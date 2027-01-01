// SPDX-License-Identifier: AGPL-3.0-or-later
// What each slot of the mount is at the moment: by the chart, by what the helper says, and by what somebody has ordered.
import type { ImageLine } from "../../../api/helper";
import type { Schemas } from "../../../api/types";
import type { ListRows } from "../../../app/lists";
import type { MountAnswer, MountSlot } from "../answers";
import { imageAt } from "../changes/mounts";
import { pendingOf, targetOf } from "./order";
import { isPart, type Told } from "./told";

type Shown = Schemas["DocumentShown"];
export type View = Pick<Schemas["MountView"], "Mount" | "Items" | "Guides" | "Documents">;

export interface SlotNow {
  number: number;
  /** Its number in the mount, from 1. */
  order: number;
  item: MountSlot;
  /** What the chart has for it. */
  image: Shown | null;
  /** `coming`: taken and on its way into the chart. `waits`: a person must look at it first. Neither is empty. */
  is: "filled" | "coming" | "waits" | "empty";
  /** The sensor is for this one now. */
  isNext: boolean;
  /** Its place among those that are ordered after it, from 1. */
  after: number | null;
  /** The sensor's software may hold an image for it. */
  isHeld: boolean;
  /** Rows of the image that this series has taken for it are missing, or nobody knows. */
  isPart: boolean;
}

export const picturesOf = ({ Items }: Pick<MountAnswer, "Items">): MountSlot[] =>
  Items.filter((one) => (one.ItemOrder ?? 0) > 0).sort((one, other) => (one.ItemOrder ?? 0) - (other.ItemOrder ?? 0));

/** One that has photo slots is for the camera: then all of its slots are. */
export const isPhotoMount = ({ Guides }: Pick<MountAnswer, "Guides">): boolean =>
  Guides.some(({ SlotKind }) => SlotKind === "Intraoral" || SlotKind === "Extraoral");

export const emptyOf = (view: View): number[] =>
  picturesOf(view)
    .map(({ MountItemNum = 0 }) => MountItemNum)
    .filter((slot) => !imageAt(view, slot));

export function slotsNow(view: View, { now, isNow, images, held }: Told): SlotNow[] {
  const inChart = new Set(view.Documents.map(({ Document }) => Document.DocNum));
  const all = picturesOf(view).map((item) => {
    const number = item.MountItemNum ?? 0;
    const image = imageAt(view, number) ?? null;
    // An image that was filed and has been taken out of its slot since leaves the slot empty.
    const open = images.filter((one) => one.State !== "Filed" || !inChart.has(one.DocNum));
    const pending = image ? null : pendingOf(open, number);
    const is = image ? "filled" : pending === null ? "empty" : pending === "Waits" ? "waits" : "coming";
    return { number, order: item.ItemOrder ?? 0, item, image, is } as const;
  });
  const state = isNow && now?.Is === "State" ? now : null;
  const next = state && targetOf(state, (slot) => all.some(({ number, is }) => number === slot && is !== "empty"));
  const queue = (state?.Next ?? []).map((one) => one.MountItemNum).filter((one) => one !== next?.MountItemNum);
  return all.map((one) => ({
    ...one,
    isNext: one.number === next?.MountItemNum,
    after: queue.includes(one.number) ? queue.indexOf(one.number) + 1 : null,
    isHeld: one.is !== "filled" && held.includes(one.number),
    isPart: images.some((line) => isPart(line) && line.Slot?.MountItemNum === one.number && isThere(line, one)),
  }));
}

/** Filed, it counts only while it lies in the slot: another one may have been put there, or a retake ordered. */
const isThere = (line: ImageLine, { is, image }: Pick<SlotNow, "is" | "image">): boolean =>
  line.State === "Filed" ? image?.Document.DocNum === line.DocNum : is !== "filled";

/** What stands on the slot. */
export function tagOf({ is, isNext, isHeld, isPart }: SlotNow, isRetake: boolean): string | null {
  if (is === "filled") return isPart ? "Incomplete" : null;
  if (isHeld) return isNext ? "Next image. One may be waiting" : "May be waiting";
  if (is === "waits") return "An image waits";
  if (is === "coming") return "Filing";
  return isNext ? "Next image" : isRetake ? "Retake" : null;
}

export const teethOf = ({ item, image }: SlotNow): string => image?.Document.ToothNumbers || item.ToothNumbers || "";

// ---- Before the start -----------------------------------------------------------------------------------------------------------------

export interface Layout {
  number: number;
  name: string;
  category: number | null;
  width: number;
  height: number;
  slots: readonly { x: number; y: number; width: number; height: number }[];
}

/** The layouts for X-rays, in the practice's order. */
export function layoutsOf(
  defs: readonly ListRows["MountDefs"][],
  items: readonly ListRows["MountItemDefs"][],
  guides: readonly ListRows["MountItemDefGuides"][],
): Layout[] {
  const photo = new Set(
    guides.filter((one) => isPhotoMount({ Guides: [one] })).map(({ MountItemDefNum }) => MountItemDefNum),
  );
  return [...defs]
    .sort((one, other) => one.ItemOrder - other.ItemOrder)
    .map((def) => ({ def, own: items.filter((one) => one.MountDefNum === def.MountDefNum && one.ItemOrder > 0) }))
    .filter(({ own }) => own.length > 0 && !own.some((one) => photo.has(one.MountItemDefNum)))
    .map(({ def, own }) => ({
      number: def.MountDefNum,
      name: def.Description,
      category: def.DefaultCat || null,
      width: def.Width || 1,
      height: def.Height || 1,
      slots: own.map(({ Xpos, Ypos, Width, Height }) => ({ x: Xpos, y: Ypos, width: Width, height: Height })),
    }));
}

/** The sensors of this computer. One without a computer's name is for all (docs/helper.md). */
export const sensorsOf = (
  devices: readonly ListRows["ImagingDevices"][],
  computer: string,
): ListRows["ImagingDevices"][] =>
  devices
    .filter(
      ({ DeviceType, ComputerName }) =>
        DeviceType === "TwainRadiograph" &&
        (ComputerName === "" || ComputerName.toLowerCase() === computer.toLowerCase()),
    )
    .sort((one, other) => one.ItemOrder - other.ItemOrder);
