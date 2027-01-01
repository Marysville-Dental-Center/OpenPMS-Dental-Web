// SPDX-License-Identifier: AGPL-3.0-or-later
// Which drawings show on what is open, and where. An image in a mount shows what is drawn on the mount over its slot, as in the Windows app
// (ControlImageDisplay.cs, GetViewerBitmap and IsDrawingInPlace).
import type { Schemas } from "../../../api/types";
import type { Point, Size } from "../../../ui/image-viewer/geometry";
import type { MountSlot } from "../answers";
import type { Drawing } from "../changes/drawings";
import { type ShownLayers, shownOnImage, shownOnMount } from "../changes/layers";
import { type Matrix, placeInSlot } from "../layout";

export interface ShownDrawing {
  drawing: Drawing;
  /** It shows only within. */
  slot?: (Point & Size) | undefined;
  /** From its own pixels to those in which it shows. Without it they are the same. */
  matrix?: Matrix;
}

const boxOf = ({ Xpos = 0, Ypos = 0, Width = 0, Height = 0 }: MountSlot): Point & Size => ({
  ...{ x: Xpos, y: Ypos },
  ...{ width: Width, height: Height },
});

type Mount = Pick<Schemas["MountView"], "Drawings" | "Documents" | "Items">;

export const drawnOnMount = (mount: Mount, shown: ShownLayers): ShownDrawing[] =>
  shownOnMount(mount, shown).map(({ drawing, slot }) => ({ drawing, ...(slot && { slot: boxOf(slot) }) }));

/** `mount`: the one that the image belongs to, once it is read. `size`: of the image as it was taken. */
export function drawnOnImage(
  { Document, Place, Drawings }: Pick<Schemas["DocumentView"], "Document" | "Place" | "Drawings">,
  mount: Mount | undefined,
  size: Size,
  shown: ShownLayers,
): ShownDrawing[] {
  // One beside the mount shows by itself.
  if (!Place || Place.ItemOrder < 1) return shownOnImage(Drawings, shown).map((drawing) => ({ drawing }));
  const slot = mount?.Items.find((one) => one.MountItemNum === Document.MountItemNum);
  if (!mount || !slot) return [];
  const [a, b, c, d, e, f] = placeInSlot({ width: slot.Width ?? 0, height: slot.Height ?? 0 }, size, Document);
  const area = a * d - b * c;
  if (!area) return [];
  const [left, top] = [e + (slot.Xpos ?? 0), f + (slot.Ypos ?? 0)];
  const matrix: Matrix = [
    ...([d / area, -b / area, -c / area, a / area] as const),
    (c * top - d * left) / area,
    (b * left - a * top) / area,
  ];
  return shownOnMount(mount, shown)
    .filter((one) => !one.slot || one.slot.MountItemNum === slot.MountItemNum)
    .map(({ drawing }) => ({ drawing, matrix }));
}

/** An image as it goes to a letter, a form or a payer: with what is drawn on itself, whatever mount it is in (ImageHelper.cs,
 * GetBitmapOfDocumentFromDb). */
export const drawnOnItself = (
  { Drawings }: Pick<Schemas["DocumentView"], "Drawings">,
  shown: ShownLayers,
): ShownDrawing[] => shownOnImage(Drawings, shown).map((drawing) => ({ drawing }));

/** What was drawn on an image before it came into its mount doesn't show there, in the Windows app neither. */
export const hiddenByMount = ({ Place, Drawings }: Pick<Schemas["DocumentView"], "Place" | "Drawings">): number =>
  Place && Place.ItemOrder > 0
    ? Drawings.filter((one) => !one.Finding && !one.MountNum && one.DrawType !== "ScaleValue").length
    : 0;
