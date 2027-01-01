// SPDX-License-Identifier: AGPL-3.0-or-later
// The list at the left: which categories there are, and what is in each. After the Windows app's ImageSelector and Documents.RefreshForPatient.
import { defsOf, isPrefOn, type Lists as PracticeLists, prefOf } from "../../app/lists";
import type { ImageRow } from "./answers";

export interface Category {
  /** Its `DefNum`; 0 when the practice has no category at all. */
  number: number;
  name: string;
  /** Small pictures stand in the list in place of lines. */
  hasPictures: boolean;
  rows: readonly ImageRow[];
}

/** What the page needs of the practice's lists. */
export interface Lists {
  /** The image categories in the practice's order, hidden ones too. */
  categories: readonly Definition[];
  isNewestFirst: boolean;
  /** What UseInternationalToothNumbers says. */
  toothNumbers: number;
  /** Not in a practice that is medical only. */
  hasTeeth: boolean;
  /** The categories that this person has open in the Windows app. */
  opened: ReadonlySet<number>;
  /** How wide the list is for this person, in pixels; null: as the page likes. */
  width: number | null;
  /** Where something new goes while no category is chosen (`ImageCategoryDefault`); 0: the practice has set none. */
  usual: number;
  /** Where the photos of the camera go (`VideoImageCategoryDefault`); 0: the practice has set none. */
  forCamera: number;
  /** A PDF opens in a window of its own, and doesn't show beside the list (`PdfLaunchWindow`). */
  hasPdfWindow: boolean;
}

export interface Definition {
  DefNum: number;
  ItemName: string;
  ItemValue: string;
  IsHidden: boolean;
}

export function listsOf({ Defs, Prefs, UserOdPrefs }: PracticeLists<"Defs" | "Prefs" | "UserOdPrefs">): Lists {
  const own = (type: string) => UserOdPrefs.filter((row) => row.FkeyType === type);
  const width = Number(own("ImageSelectorWidth")[0]?.ValueString);
  return {
    categories: defsOf(Defs, "ImageCats", { withHidden: true }),
    isNewestFirst: /^(1|true)$/i.test(prefOf(Prefs, "ImagingOrderDescending")),
    toothNumbers: Number(prefOf(Prefs, "UseInternationalToothNumbers")) || 0,
    hasTeeth: !isPrefOn(Prefs, "PracticeIsMedicalOnly"),
    opened: new Set(own("ImageCategoryExpanded").map((row) => row.Fkey)),
    width: width > 0 ? width : null,
    usual: Number(prefOf(Prefs, "ImageCategoryDefault")) || 0,
    forCamera: Number(prefOf(Prefs, "VideoImageCategoryDefault")) || 0,
    hasPdfWindow: isPrefOn(Prefs, "PdfLaunchWindow"),
  };
}

/** Where something new goes: where one is, if that isn't hidden. After Defs.cs, GetImageCategoryForNew. */
export function categoryForNew(now: number | undefined, { categories, usual }: Lists): Definition | undefined {
  const open = categories.filter((one) => !one.IsHidden);
  const by = (number: number | undefined) => open.find((one) => one.DefNum === number);
  return by(now) ?? by(usual) ?? open[0];
}

/** The day in the practice: the API writes times in its zone. */
export const dayOf = (row: { DateCreated?: string | null }): string => row.DateCreated?.slice(0, 10) ?? "";

/** By day only, then documents before mounts, then by number. */
function inOrder(rows: readonly ImageRow[], isNewestFirst: boolean): ImageRow[] {
  const turn = isNewestFirst ? -1 : 1;
  return [...rows].sort((one, other) => {
    const [a, b] = [dayOf(one), dayOf(other)];
    if (a !== b) return a < b ? -turn : turn;
    const isMount = Number(one.MountNum !== undefined) - Number(other.MountNum !== undefined);
    return isMount || (one.MountNum ?? one.DocNum ?? 0) - (other.MountNum ?? other.DocNum ?? 0);
  });
}

export function categoriesOf(rows: readonly ImageRow[], { categories, isNewestFirst }: Lists): Category[] {
  const known = new Set(categories.map((one) => one.DefNum));
  const first = categories.find((one) => !one.IsHidden)?.DefNum ?? 0;
  const inCategory = new Map<number, ImageRow[]>();
  for (const row of inOrder(rows, isNewestFirst)) {
    // One that is no image category any more would hide what is in it.
    const number = row.DocCategory !== null && known.has(row.DocCategory) ? row.DocCategory : first;
    const there = inCategory.get(number);
    if (there) there.push(row);
    else inCategory.set(number, [row]);
  }
  const shown = categories
    .map((one) => ({
      number: one.DefNum,
      name: one.IsHidden ? `${one.ItemName} (hidden)` : one.ItemName,
      hasPictures: one.ItemValue.includes("M"),
      rows: inCategory.get(one.DefNum) ?? [],
      isShown: !one.IsHidden || inCategory.has(one.DefNum),
    }))
    .filter((one) => one.isShown)
    .map(({ isShown: _, ...one }) => one);
  const left = first === 0 ? inCategory.get(0) : undefined;
  return left ? [{ number: 0, name: "Without a category", hasPictures: false, rows: left }, ...shown] : shown;
}
