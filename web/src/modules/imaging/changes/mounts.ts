// SPDX-License-Identifier: AGPL-3.0-or-later
// Images in the slots of a mount: where one may go, what is sent for it, and how it gets back. After the Windows app
// (ControlImageDisplay.cs, panelMain_MouseUp; ControlImages.cs, ToolBarUnmount_Click; MountSaves.cs). What an image takes from its new slot the API decides.
import type { Operations, Schemas } from "../../../api/types";

type Mount = Pick<Schemas["MountView"], "Items" | "Documents">;
type Shown = Mount["Documents"][number];
type Place = Operations["placeMountImage"]["Body"];
type Change = Schemas["DocumentChange"];

const numberOf = ({ Document }: Shown) => Document.DocNum ?? 0;
export const imageIn = ({ Documents }: Mount, docNum: number): Shown | undefined =>
  Documents.find((one) => numberOf(one) === docNum);

/** What the slot shows: the first by number, if there are several. */
export const imageAt = ({ Documents }: Mount, slot: number): Shown | undefined =>
  Documents.filter(({ Document }) => Document.MountItemNum === slot).sort((a, b) => numberOf(a) - numberOf(b))[0];

const orderOf = ({ Items }: Mount, slot: number | null | undefined) =>
  Items.find((one) => one.MountItemNum === slot)?.ItemOrder ?? null;
/** A slot for an image has a number from 1 on. 0 is a text, and below are the unmounted images. */
const isSlot = (mount: Mount, slot: number | null | undefined) => (orderOf(mount, slot) ?? 0) > 0;

/** The images in its slots, without those beside the mount. */
export const imagesInSlots = (mount: Mount): Shown[] =>
  mount.Items.filter((item) => (item.ItemOrder ?? 0) > 0).flatMap(
    (item) => imageAt(mount, item.MountItemNum ?? 0) ?? [],
  );

export const seen = ({ Document, ETag }: Shown): Schemas["ImageSeen"] => ({ DocNum: Document.DocNum ?? 0, ETag });

/** What somebody does with an image. */
export type Gesture = { does: "move"; docNum: number; slot: number } | { does: "unmount"; docNum: number };

/** What is sent for it. Null: it changes nothing, or there is no such place. */
export function placeOf(mount: Mount, gesture: Gesture): Place | null {
  const image = imageIn(mount, gesture.docNum);
  if (!image) return null;
  const isInSlot = isSlot(mount, image.Document.MountItemNum);
  if (gesture.does === "unmount") return isInSlot ? { Gesture: "Unmount", Document: seen(image) } : null;
  const { slot } = gesture;
  if (!isSlot(mount, slot) || image.Document.MountItemNum === slot) return null;
  const there = imageAt(mount, slot);
  return {
    Gesture: isInSlot ? "MoveToSlot" : "Remount",
    Document: seen(image),
    MountItemNum: slot,
    InSlot: there ? seen(there) : null,
  };
}

/** Where the images of a gesture are: to see afterwards whether a colleague has moved one. An unmounted one is in `null`. */
export type Places = ReadonlyMap<number, number | null>;
export function placesOf(mount: Mount, docNums: Iterable<number>): Places {
  return new Map(
    [...docNums].flatMap((docNum) => {
      const image = imageIn(mount, docNum);
      const at = image?.Document.MountItemNum ?? null;
      return image ? [[docNum, isSlot(mount, at) ? at : null] as const] : [];
    }),
  );
}
export const areSamePlaces = (one: Places, other: Places): boolean =>
  one.size === other.size && [...one].every(([docNum, at]) => other.has(docNum) && other.get(docNum) === at);

/** The gesture that takes one back. `moved` is what it was done with, `other` the image that was in the slot. */
export function wayBack(before: Places, moved: number, other: number | null): Gesture {
  const at = before.get(moved) ?? null;
  // It was in a slot: there it goes again, and who is there now was there before and changes places with it.
  if (at !== null) return { does: "move", docNum: moved, slot: at };
  // It was unmounted. The one that it drove out takes its slot again and drives it out.
  const slot = other === null ? null : (before.get(other) ?? null);
  return other !== null && slot !== null ? { does: "move", docNum: other, slot } : { does: "unmount", docNum: moved };
}

/** A move takes away the crop and may change the teeth. This gives both again, one save for each. */
export function repairs(before: Shown["Document"], now: Shown["Document"]): Change[] {
  const { CropX = 0, CropY = 0, CropW = 0, CropH = 0, ToothNumbers = "" } = before;
  const isCropped =
    CropX !== (now.CropX ?? 0) ||
    CropY !== (now.CropY ?? 0) ||
    CropW !== (now.CropW ?? 0) ||
    CropH !== (now.CropH ?? 0);
  return [
    ...(isCropped ? [{ CropX, CropY, CropW, CropH, Reason: "Adjust" as const }] : []),
    ...(ToothNumbers !== (now.ToothNumbers ?? "") ? [{ ToothNumbers, Reason: "Teeth" as const }] : []),
  ];
}

/** Nobody has changed the image between the two, as far as its record says. Where it lies `placesOf` compares. */
export function isSameImage(one: Shown["Document"], other: Shown["Document"]): boolean {
  const [a, b] = [one, other].map((image) => ({ ...image, DateTStamp: null, MountItemNum: null })) as [object, object];
  return Object.entries(a).every(([field, value]) => value === (b as Record<string, unknown>)[field]);
}

/** An image that leaves its mount keeps what the mount gave it. This gives it what it had before, in one save. Null: nothing is different. */
export function asBefore(before: Shown["Document"], now: Shown["Document"]): Change | null {
  const { DocCategory = null, Description = "", ToothNumbers = "" } = before;
  const own = {
    ...(Description !== (now.Description ?? "") && { Description }),
    ...(ToothNumbers !== (now.ToothNumbers ?? "") && { ToothNumbers }),
  };
  const isMoved = DocCategory !== (now.DocCategory ?? null);
  if (Object.keys(own).length > 0) return { ...own, ...(isMoved && { DocCategory }), Reason: "ItemInfo" };
  return isMoved ? { DocCategory, Reason: "Category" } : null;
}

// ---- Words -----------------------------------------------------------------------------------------------------------------------------

/** "slot 3", "the unmounted images". */
export const placeWords = (mount: Mount, slot: number | null): string => {
  const order = orderOf(mount, slot);
  return order && order > 0 ? `slot ${order}` : "the unmounted images";
};

/** What a gesture will do, to be read before it is done. Null: nothing. */
export function willDo(mount: Mount, gesture: Gesture): string | null {
  const place = placeOf(mount, gesture);
  if (!place) return null;
  if (gesture.does === "unmount") return "Out of its slot, to the unmounted images";
  const to = placeWords(mount, gesture.slot);
  if (!place.InSlot) return `To ${to}`;
  return place.Gesture === "MoveToSlot"
    ? `Changes places with ${to}`
    : `To ${to}; the image there goes to the unmounted images`;
}
/** The same once it is done. */
export function wasDone(before: Mount, gesture: Gesture): string {
  const from = placeWords(before, imageIn(before, gesture.docNum)?.Document.MountItemNum ?? null);
  if (gesture.does === "unmount") return `Unmounted from ${from}`;
  const to = placeWords(before, gesture.slot);
  const isTaken = imageAt(before, gesture.slot) !== undefined;
  if (!isTaken) return `Moved from ${from} to ${to}`;
  return placeOf(before, gesture)?.Gesture === "MoveToSlot"
    ? `${from[0]?.toUpperCase()}${from.slice(1)} and ${to} changed places`
    : `Moved from ${from} to ${to}. The image that was there is unmounted`;
}

export interface FreeSlot {
  mountItemNum: number;
  /** Its number in the mount, from 1 on. */
  order: number;
}
/** The slots without an image, from that one on, and after the last one those before it (ControlImageDisplay.cs, GetAvailSlots). */
export function freeSlots(mount: Mount, from: number | null = null): FreeSlot[] {
  const free = mount.Items.flatMap(({ MountItemNum = 0, ItemOrder }) =>
    (ItemOrder ?? 0) > 0 && !imageAt(mount, MountItemNum)
      ? [{ mountItemNum: MountItemNum, order: ItemOrder ?? 0 }]
      : [],
  ).sort((one, other) => one.order - other.order);
  const first = orderOf(mount, from) ?? 0;
  return [...free.filter(({ order }) => order >= first), ...free.filter(({ order }) => order < first)];
}
/** Where an unmounted one goes when nobody says where. */
export const firstFree = (mount: Mount): number | null => freeSlots(mount)[0]?.mountItemNum ?? null;

const images = (count: number) => (count === 1 ? "1 image" : `${count} images`);

/** Before "Split": it can't be undone. */
export const splitQuestion = ({ Documents }: Mount) => ({
  title: "Split the mount?",
  text: `${images(Documents.length)} will stand in the list one by one. The empty mount is deleted, unless it has a note or drawings.`,
});
export function splitWords({ DocNums, MountDeleted, KeptFor }: Operations["splitMount"]["Answer"]): string {
  const kept = KeptFor === "Note" ? " because of its note" : KeptFor === "Drawings" ? " because of its drawings" : "";
  return `${images(DocNums.length)} taken out. ${MountDeleted ? "The empty mount is deleted." : `The empty mount stays${kept}.`}`;
}
