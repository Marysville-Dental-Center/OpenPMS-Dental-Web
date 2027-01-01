// SPDX-License-Identifier: AGPL-3.0-or-later
// Where each picture of a mount lies. All lengths are the mount's own pixels, in which its slots are measured too. Written anew after the
// Windows app (Open PMS - Dental); each function names the place its rule comes from.
import type { MountAnswer, MountedDocument, MountSlot } from "./answers";

export interface Size {
  width: number;
  height: number;
}

/** Of .NET's Math.Round: a half goes to the even neighbor. */
export function roundHalfToEven(value: number): number {
  const near = Math.round(value);
  return Math.abs(value % 1) === 0.5 && near % 2 !== 0 ? near - 1 : near;
}

export function cosAndSin(degrees: number): [number, number] {
  const quarters = degrees / 90;
  // Exact for the quarter turns, which nearly all are.
  if (Number.isInteger(quarters)) {
    const quarter = ((quarters % 4) + 4) % 4;
    return [[1, 0, -1, 0][quarter] ?? 1, [0, 1, 0, -1][quarter] ?? 0];
  }
  const angle = (degrees * Math.PI) / 180;
  return [Math.cos(angle), Math.sin(angle)];
}

/** The room that a picture needs after its turn. */
export function turnedSize(image: Size, degrees: number): Size {
  const [cos, sin] = cosAndSin(degrees);
  return {
    width: Math.abs(image.width * cos) + Math.abs(image.height * sin),
    height: Math.abs(image.width * sin) + Math.abs(image.height * cos),
  };
}

/**
 * How large the picture is in the slot, as a factor, when all of it just fits after its turn. OpenPmsDentalBusiness/Imaging/ImageHelper.cs,
 * CalcSizeFit, with its rounding to whole pixels, and WpfControlsOD/Misc/ImageTools.cs, CalcScaleFit.
 */
export function fitScale(slot: Size, image: Size, degrees: number): number {
  const { width, height } = turnedSize(image, degrees);
  const isWider = slot.width / slot.height > width / height;
  return slot.width / roundHalfToEven(isWider ? (height * slot.width) / slot.height : width);
}

type Crop = { x: number; y: number; width: number; height: number };

/**
 * The part of the turned picture that is shown: its center, from the picture's center to the right and up, and its size. Null when nothing is
 * cut off. An old crop was measured from the corner of the picture before it was turned; ImageHelper.cs, ConvertCropIfNeeded, does the same.
 */
export function cropOf(document: MountedDocument, image: Size): Crop | null {
  const { CropX: x = 0, CropY: y = 0, CropW: width = 0, CropH: height = 0, DegreesRotated: degrees = 0 } = document;
  if (width <= 0 || height <= 0) return null;
  // At another angle the Windows app leaves an old crop as it is.
  if (!document.IsCropOld || ![0, 90, 180, 270].includes(degrees)) return { x, y, width, height };
  const [cos, sin] = cosAndSin(degrees);
  const right = (x + Math.trunc(width / 2) - Math.trunc(image.width / 2)) * (document.IsFlipped ? -1 : 1);
  const down = y + Math.trunc(height / 2) - Math.trunc(image.height / 2);
  const isOnItsSide = sin !== 0;
  return {
    x: right * cos - down * sin + 0,
    y: -(right * sin + down * cos) + 0,
    width: isOnItsSide ? height : width,
    height: isOnItsSide ? width : height,
  };
}

/** From picture to slot, as SVG and CSS write it: x' = a*x + c*y + e, y' = b*x + d*y + f. */
export type Matrix = readonly [a: number, b: number, c: number, d: number, e: number, f: number];

/**
 * Lays a picture into its slot. First it is flipped left to right, then turned clockwise, then moved by its crop, then made larger or
 * smaller. What is too much is cut off at the slot's edge. OpenPmsDental/User Controls/ControlImageDisplay.cs, DrawMountOne.
 */
export function placeInSlot(slot: Size, image: Size, document: MountedDocument): Matrix {
  const degrees = document.DegreesRotated ?? 0;
  const [cos, sin] = cosAndSin(degrees);
  const crop = cropOf(document, image);
  // Only the width of a crop counts, so a crop of another shape than the slot shows more or less height.
  const scale = crop ? slot.width / crop.width : fitScale(slot, image, degrees);
  const mirror = document.IsFlipped ? -scale : scale;
  const a = mirror * cos + 0;
  const b = mirror * sin + 0;
  const c = -sin * scale + 0;
  const d = cos * scale + 0;
  return [
    a,
    b,
    c,
    d,
    slot.width / 2 - (crop?.x ?? 0) * scale - (a * image.width + c * image.height) / 2,
    slot.height / 2 + (crop?.y ?? 0) * scale - (b * image.width + d * image.height) / 2,
  ];
}

/** A slot for a picture, and what is in it. */
export interface Place {
  slot: MountSlot;
  /** The first of the images in it, by number, as the Windows app shows it. */
  document: MountedDocument | null;
  /** More than these can't be seen. */
  hidden: number;
  /** What a camera is to take there. */
  guide: string;
}

export interface Parts {
  /** By their number in the mount. */
  places: Place[];
  texts: MountSlot[];
  /** Images that belong to the mount and are in none of its slots. */
  beside: Place[];
}

export function partsOf(mount: MountAnswer): Parts {
  const byOrder = [...mount.Items].sort(
    (one, other) =>
      (one.ItemOrder ?? 0) - (other.ItemOrder ?? 0) || (one.MountItemNum ?? 0) - (other.MountItemNum ?? 0),
  );
  const places = byOrder
    .filter((slot) => !isText(slot))
    .map((slot): Place => {
      const inIt = mount.Documents.map(({ Document }) => Document)
        .filter((document) => document.MountItemNum === slot.MountItemNum)
        .sort((one, other) => (one.DocNum ?? 0) - (other.DocNum ?? 0));
      return {
        slot,
        document: inIt[0] ?? null,
        hidden: Math.max(0, inIt.length - 1),
        guide: mount.Guides.find((guide) => guide.MountItemNum === slot.MountItemNum)?.GuideLabel ?? "",
      };
    });
  return {
    places: places.filter(({ slot }) => (slot.ItemOrder ?? 0) > 0),
    texts: byOrder.filter(isText),
    beside: places.filter(({ slot }) => (slot.ItemOrder ?? 0) < 0),
  };
}

const isText = (slot: MountSlot) => slot.ItemOrder === 0;

const middleOf = ({ Xpos = 0, Ypos = 0, Width = 0, Height = 0 }: MountSlot) => ({
  x: Xpos + Width / 2,
  y: Ypos + Height / 2,
});

/** The slot above or below: of those whose middle is beyond the edge, the nearest, and sideways counts double. */
export function placeBeyond(places: readonly Place[], from: Place, direction: "up" | "down"): Place | undefined {
  const start = middleOf(from.slot);
  const sign = direction === "down" ? 1 : -1;
  const distance = (place: Place) => {
    const middle = middleOf(place.slot);
    return sign * (middle.y - start.y) + 2 * Math.abs(middle.x - start.x);
  };
  return places
    .filter((place) => sign * (middleOf(place.slot).y - start.y) > (from.slot.Height ?? 0) / 2)
    .sort((one, other) => distance(one) - distance(other))[0];
}
