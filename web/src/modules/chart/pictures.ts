// SPDX-License-Identifier: AGPL-3.0-or-later
// Which images the Chart shows (ControlChart.FillImages in the Windows app).
import type { Def, Lists } from "./lists";
import type { Chart } from "./rows";

export type Picture = NonNullable<Chart["Images"]>[number];

/** The image categories that the practice shows in the Chart: those with an X among their letters. */
export const categoriesOf = (lists: Lists): readonly Def[] =>
  lists.defsOf("ImageCats").filter((one) => !one.IsHidden && one.ItemValue.includes("X"));

/** The newest last, as in the Windows app. An image that is in a mount is seen there. */
export function picturesOf(images: readonly Picture[], lists: Lists, category: number | "all"): readonly Picture[] {
  const shown = new Set(categoriesOf(lists).map((one) => one.DefNum));
  return images
    .filter(({ MountItemNum, DocCategory }) => !MountItemNum && DocCategory !== null && shown.has(DocCategory))
    .filter(({ DocCategory }) => category === "all" || DocCategory === category)
    .toSorted((one, other) => (one.DateCreated ?? "").localeCompare(other.DateCreated ?? ""));
}

export const keyOfPicture = ({ MountNum, DocNum }: Picture): string => (MountNum ? `m${MountNum}` : `d${DocNum}`);
