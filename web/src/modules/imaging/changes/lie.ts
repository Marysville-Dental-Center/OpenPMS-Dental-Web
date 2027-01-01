// SPDX-License-Identifier: AGPL-3.0-or-later
// How an image lies: flipped, turned, cropped. What each button does to it, and what of it is saved. After the Windows app
// (ControlImageDisplay.cs, ToolBarFlip_Click and those below it, and panelMain_MouseUp; FrmDocumentSize, FrmDocumentSizeMount, ImageTools.cs).
import type { Schemas } from "../../../api/types";
import { cosAndSin, type Point, turnedSize } from "../../../ui/image-viewer/geometry";
import { roundHalfToEven, type Size } from "../layout";

type Document = Schemas["Document"];
type Change = Schemas["DocumentChange"];
type Reason = NonNullable<Change["Reason"]>;

/** As it is stored. A crop's place is that of its center from the image's center, to the right and up, after the turn. Width 0: none. */
export type Lie = Required<Pick<Document, "IsFlipped" | "DegreesRotated" | "CropX" | "CropY" | "CropW" | "CropH">>;
const NO_CROP = { CropX: 0, CropY: 0, CropW: 0, CropH: 0 };

export function lieOf(document: Document): Lie {
  const { IsFlipped = false, DegreesRotated = 0, CropX = 0, CropY = 0, CropW = 0, CropH = 0 } = document;
  return { IsFlipped, DegreesRotated, CropX, CropY, CropW, CropH };
}
export const isSameLie = (one: Lie, other: Lie): boolean =>
  (Object.keys(one) as (keyof Lie)[]).every((name) => one[name] === other[name]);

/** A crop of an old version was measured another way. It is stored anew (`prepareDocumentImage`) before anything else of it changes. */
export const needsNewCrop = ({ IsCropOld, CropW = 0, CropH = 0 }: Document): boolean =>
  IsCropOld === true && CropW > 0 && CropH > 0;

export const CROP_FIRST = "Remove crop before attempting to change rotation.";
/** A crop in the middle may be turned. Of one beside it, even only to one side, another part of the image would show then. */
const isOffCenter = ({ CropX, CropY, CropW }: Lie) => CropW > 0 && (CropX !== 0 || CropY !== 0);
/** What Size/Rotation and the API refuse to turn: aside both ways. */
const isCroppedAside = ({ CropX, CropY, CropW }: Lie) => CropW > 0 && CropX !== 0 && CropY !== 0;

/** What a button makes of it, or why it can't. */
export type Made = { to: Lie; reason: Reason } | { why: string };

/** Left and right change places on the screen, however the image is turned. */
export function flip(from: Lie): Made {
  const turned: Record<number, number> = { 90: 270, 270: 90 };
  return {
    to: { ...from, IsFlipped: !from.IsFlipped, DegreesRotated: turned[from.DegreesRotated] ?? from.DegreesRotated },
    reason: "Flip",
  };
}

const TURNS = { RotateLeft: -90, RotateRight: 90, Rotate180: 180 } as const;

export function rotate(from: Lie, reason: keyof typeof TURNS, isInMount: boolean): Made {
  if (isOffCenter(from)) return { why: CROP_FIRST };
  const DegreesRotated = (from.DegreesRotated + TURNS[reason] + 360) % 360;
  // In a slot the same part of the image shows afterwards.
  const isOnItsSide = isInMount && from.CropW !== 0 && reason !== "Rotate180";
  return {
    to: { ...from, DegreesRotated, ...(isOnItsSide && { CropW: from.CropH, CropH: from.CropW }) },
    reason,
  };
}

const sizeBetween = (one: Point, other: Point) =>
  rounded({ width: Math.abs(one.x - other.x), height: Math.abs(one.y - other.y) });
/** Not a click or a line. */
export function isRectangle(one: Point, other: Point): boolean {
  const { width, height } = sizeBetween(one, other);
  return width >= 1 && height >= 1;
}

/** A rectangle on the turned image, between two of its corners, measured from the image's center to the right and down. */
export function crop(from: Lie, one: Point, other: Point): Made {
  const { width, height } = sizeBetween(one, other);
  if (!isRectangle(one, other)) return { why: "Drag a rectangle over the part that is to stay." };
  const CropX = roundHalfToEven((one.x + other.x) / 2) + 0;
  const CropY = roundHalfToEven(-(one.y + other.y) / 2) + 0;
  return { to: { ...from, CropX, CropY, CropW: width, CropH: height }, reason: "Crop" };
}

export const removeCrop = (from: Lie): Made => ({ to: { ...from, ...NO_CROP }, reason: "Size" });
export const resetAll = (): Made => ({ to: { ...NO_CROP, IsFlipped: false, DegreesRotated: 0 }, reason: "Size" });

// ---- Size/Rotation ---------------------------------------------------------------------------------------------------------------------

/** What somebody typed for the degrees; empty is none. In a slot only whole ones. */
export function degreesOf(text: string, isInMount: boolean): number | null {
  const typed = text.trim();
  if (typed === "") return 0;
  return (isInMount ? /^-?\d{1,5}$/ : /^-?\d{1,5}(\.\d{1,4})?$/).test(typed) ? Number(typed) : null;
}

/** Of a single image. */
export function sizeOf(from: Lie, { IsFlipped, DegreesRotated }: Pick<Lie, "IsFlipped" | "DegreesRotated">): Made {
  if (isCroppedAside(from) && DegreesRotated !== from.DegreesRotated) return { why: CROP_FIRST };
  return { to: { ...from, IsFlipped, DegreesRotated }, reason: "Size" };
}

/** The part of the turned image that all of it needs in a slot of this shape: wider or higher than the image itself. */
function fitting(slot: Size, image: Size, degrees: number): Size {
  const turned = turnedSize(image, degrees);
  const shape = slot.width / slot.height;
  const isWider = shape > turned.width / turned.height;
  return rounded(
    isWider
      ? { width: turned.height * shape, height: turned.height }
      : { width: turned.width, height: turned.width / shape },
  );
}
const rounded = ({ width, height }: Size): Size => ({
  width: roundHalfToEven(width),
  height: roundHalfToEven(height),
});
const centered = ({ width, height }: Size) => ({ CropX: 0, CropY: 0, CropW: width, CropH: height });

/** In percent, with one place behind the point; 100 is all of the image. */
export function zoomOf({ DegreesRotated, CropW, CropH }: Lie, slot: Size, image: Size): number {
  if (CropW === 0 || CropH === 0) return 100;
  return Math.round((fitting(slot, image, DegreesRotated).width / CropW) * 1000) / 10;
}

/** In percent, with one place behind the point; 100 is one pixel of the image on one of the mount. */
export function zoomOfPixels({ DegreesRotated, CropW }: Lie, slot: Size, image: Size): number {
  const isOnItsSide = DegreesRotated === 90 || DegreesRotated === 270;
  const { width, height } = isOnItsSide ? { width: slot.height, height: slot.width } : slot;
  // The height of a crop isn't looked at, here as where the image is drawn.
  const scale = CropW === 0 ? Math.min(width / image.width, height / image.height) : width / CropW;
  return Math.round(scale * 1000) / 10;
}

export type Shown = "Fit" | "100%" | "Fill" | { zoom: number };

/** Of an image in a slot: flipped, turned, and how much of it shows. */
export function sizeInSlot(
  from: Lie,
  { IsFlipped, DegreesRotated }: Pick<Lie, "IsFlipped" | "DegreesRotated">,
  shown: Shown,
  slot: Size,
  image: Size,
): Made {
  const turned = { ...from, IsFlipped, DegreesRotated };
  if (shown === "Fit") return { to: { ...turned, ...NO_CROP }, reason: "Size" };
  if (shown === "100%") {
    const isUpright = DegreesRotated % 180 === 0;
    const size = isUpright ? slot : { width: slot.height, height: slot.width };
    return { to: { ...turned, ...centered(size) }, reason: "Size" };
  }
  if (shown === "Fill") return { to: { ...turned, ...centered(filling(slot, image, DegreesRotated)) }, reason: "Size" };
  const { zoom } = shown;
  if (!(zoom >= 1)) return { why: "Zoom must be at least 1, and typically closer to 100." };
  const isTurned = DegreesRotated !== from.DegreesRotated;
  if (isCroppedAside(from) && isTurned) return { why: CROP_FIRST };
  if (!isTurned && zoom === zoomOf(from, slot, image)) return { to: turned, reason: "Size" };
  const width = (fitting(slot, image, DegreesRotated).width / zoom) * 100;
  const size = rounded({ width, height: (width / slot.width) * slot.height });
  return { to: { ...turned, CropW: size.width, CropH: size.height }, reason: "Size" };
}

/** The largest part of the image in the slot's shape, so that nothing of the slot stays empty. Exact for quarter turns. */
function filling(slot: Size, image: Size, degrees: number): Size {
  const [cos, sin] = cosAndSin(degrees);
  const across = [image.width * cos, image.height * sin];
  const down = [image.width * sin, image.height * cos];
  const least = ([one = 0, other = 0]: number[]) => Math.min(Math.abs(one + other), Math.abs(one - other));
  const width = roundHalfToEven(least(across));
  const height = least(down);
  const shape = slot.width / slot.height;
  return rounded(shape > width / height ? { width, height: width / shape } : { width: height * shape, height });
}

// ---- Adjust: an image is dragged within its slot ---------------------------------------------------------------------------------------

/** `by`: how far it was dragged, to the right and down, in the mount's pixels. */
export function adjust(from: Lie, by: { x: number; y: number }, slot: Size, image: Size): Made {
  const size =
    from.CropW === 0 || from.CropH === 0
      ? fitting(slot, image, from.DegreesRotated)
      : { width: from.CropW, height: from.CropH };
  const scale = slot.width / size.width;
  // The image goes right, so the part of it that shows goes left; and up is more.
  const middle = {
    CropX: from.CropX + roundHalfToEven(-by.x / scale),
    CropY: from.CropY + roundHalfToEven(by.y / scale),
  };
  const isLost = !touches(image, from.DegreesRotated, middle, size);
  const to = { ...from, ...(isLost ? { CropX: 0, CropY: 0 } : middle), CropW: size.width, CropH: size.height };
  return { to, reason: "Adjust" };
}

/** Whether anything of the turned image is in the part that would show. Two rectangles are apart when one of their sides parts them. */
function touches(image: Size, degrees: number, { CropX, CropY }: Pick<Lie, "CropX" | "CropY">, part: Size): boolean {
  const [cos, sin] = cosAndSin(degrees);
  // To the right and down, from the image's center.
  const center = { x: CropX, y: -CropY };
  const turned = turnedSize(image, degrees);
  if (Math.abs(center.x) >= (turned.width + part.width) / 2) return false;
  if (Math.abs(center.y) >= (turned.height + part.height) / 2) return false;
  const along = Math.abs(center.x * cos + center.y * sin);
  const across = Math.abs(center.y * cos - center.x * sin);
  const around = turnedSize(part, -degrees);
  return along < (image.width + around.width) / 2 && across < (image.height + around.height) / 2;
}

// ---- What is saved ---------------------------------------------------------------------------------------------------------------------

/** Only the fields that change. Null: nothing does. */
export function lieChange(from: Lie, to: Lie, reason: Reason): Change | null {
  const names = (Object.keys(to) as (keyof Lie)[]).filter((name) => from[name] !== to[name]);
  if (names.length === 0) return null;
  return { ...Object.fromEntries(names.map((name) => [name, to[name]])), Reason: reason };
}

const BACK: Partial<Record<Reason, Reason>> = { RotateLeft: "RotateRight", RotateRight: "RotateLeft" };

/**
 * The saves that lead from `to` back to `from`, in their order. An image that is cropped aside isn't turned, so it is turned first and then gets
 * its crop again.
 */
export function wayBack(from: Lie, to: Lie, reason: Reason): Change[] {
  const back = BACK[reason] ?? reason;
  const isTurned = from.DegreesRotated !== to.DegreesRotated && reason === "Size";
  const steps =
    isTurned && isCroppedAside(from)
      ? [
          lieChange(to, { ...to, IsFlipped: from.IsFlipped, DegreesRotated: from.DegreesRotated }, back),
          lieChange({ ...to, IsFlipped: from.IsFlipped, DegreesRotated: from.DegreesRotated }, from, back),
        ]
      : [lieChange(to, from, back)];
  return steps.filter((one) => one !== null);
}
