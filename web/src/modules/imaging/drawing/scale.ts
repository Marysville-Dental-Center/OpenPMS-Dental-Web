// SPDX-License-Identifier: AGPL-3.0-or-later
// Whose scale counts. After the Windows app (ControlImageDisplay.cs, ToolBarMeasure_Click): an image by itself has its own, and without one it
// gets the practice's usual one at the first length. A mount has its own, which was set when it was made, or none.
import type { Schemas } from "../../../api/types";
import type { Point } from "../../../ui/image-viewer/geometry";
import type { Spacing } from "../../../ui/image-viewer/image";
import { spacingOfScale } from "../../../ui/image-viewer/measure";
import { type Drawing, lengthOf, scaleIn } from "../changes/drawings";
import { placeInSlot, type Size } from "../layout";

export interface ScaleInUse {
  spacing: Spacing;
  from: "image" | "mount" | "practice";
}
export const FROM = {
  image: "the image's scale",
  mount: "the mount's scale",
  practice: "the practice's usual scale",
} as const satisfies Record<ScaleInUse["from"], string>;

const scaleOf = (text: string | undefined, from: ScaleInUse["from"]): ScaleInUse | null => {
  const spacing = spacingOfScale(text ?? "");
  return spacing && { spacing, from };
};

/** On a mount no other counts. */
export const scaleOnMount = (drawings: readonly Drawing[]): ScaleInUse | null =>
  scaleOf(scaleIn(drawings)?.DrawingSegment, "mount");

/** `usual`: the preference `ImagingDefaultScaleValue`. `mount`: of an image in a slot, once it is read. */
export function scaleOnImage(
  { Document, Place, Drawings }: Pick<Schemas["DocumentView"], "Document" | "Place" | "Drawings">,
  mount: Pick<Schemas["MountView"], "Drawings" | "Items"> | undefined,
  size: Size,
  usual: string,
): ScaleInUse | null {
  if (!Place || Place.ItemOrder < 1) {
    const own = scaleIn(Drawings);
    return own ? scaleOf(own.DrawingSegment, "image") : Place ? null : scaleOf(usual, "practice");
  }
  // As long as a line over its slot would be on the mount.
  const scale = mount && scaleOnMount(mount.Drawings);
  const slot = mount?.Items.find((one) => one.MountItemNum === Document.MountItemNum);
  if (!scale || !slot) return null;
  const [a, b] = placeInSlot({ width: slot.Width ?? 0, height: slot.Height ?? 0 }, size, Document);
  const each = Math.hypot(a, b);
  return { ...scale, spacing: { ...scale.spacing, x: scale.spacing.x * each, y: scale.spacing.y * each } };
}

/** All parts of a line together: "12.3 mm". */
export const lengthWords = (points: readonly Point[], { spacing: { x, unit, decimals } }: ScaleInUse): string =>
  `${(lengthOf(points) * x).toFixed(decimals)} ${unit}`.trimEnd();
