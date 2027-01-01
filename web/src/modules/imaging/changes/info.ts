// SPDX-License-Identifier: AGPL-3.0-or-later
// The details of an image and of a mount: what is checked before they are saved, and what is sent. After the Windows app's FrmDocInfo.xaml.cs
// and FrmMountEdit.xaml.cs (butSave_Click of each).
import type { Schemas } from "../../../api/types";
import { type Day, shortDate, timeText } from "../../../ui/dates";
import { timeFrom } from "../../../ui/times";

type Document = Schemas["Document"];
type Mount = Schemas["Mount"];

/** Day and time apart, as they are typed. */
export interface When {
  day: Day | null;
  minutes: number | null;
}
export const whenOf = (stored: string | null | undefined): When => ({
  day: stored?.slice(0, 10) || null,
  minutes: timeFrom(stored),
});

/** `timeAt`: useTimeAt. The seconds aren't shown, and stay as long as the minute does. */
export function storedWhen(
  { day, minutes }: When,
  before: string | null | undefined,
  timeAt: (day: Day, minutes: number) => string,
): string | null {
  const was = whenOf(before);
  if (was.day === day && was.minutes === minutes) return before ?? null;
  if (!day || minutes === null) return null;
  const made = timeAt(day, minutes);
  return minutes === was.minutes && before ? `${made.slice(0, 17)}${before.slice(17, 19)}${made.slice(19)}` : made;
}

export const whenWords = (stored: string | null | undefined): string => {
  const { day, minutes } = whenOf(stored);
  return [shortDate(day), minutes === null ? "" : timeText(minutes)].filter(Boolean).join(" ");
};

/** Otherwise somebody could make an image of long ago one of today, and delete it then. */
export const isLater = (next: string | null, before: string | null | undefined): boolean =>
  next !== null && (!before || Date.parse(next) > Date.parse(before));
/** `why`: what is missing to delete it as it is now. */
export const laterFault = (what: "image" | "mount", before: string | null, next: string | null, why: string): string =>
  `Not allowed to future date this ${what} from ${whenWords(before)} to ${whenWords(next)}. ${why}`;

// ---- What is sent ----------------------------------------------------------------------------------------------------------------------

export type ImageInfo = Pick<
  Required<Document>,
  "DocCategory" | "DateCreated" | "ProvNum" | "Description" | "ImgType" | "ToothNumbers" | "PrintHeading"
>;
export const imageInfo = (document: Document): ImageInfo => ({
  DocCategory: document.DocCategory ?? null,
  DateCreated: document.DateCreated ?? null,
  ProvNum: document.ProvNum ?? null,
  Description: document.Description ?? "",
  ImgType: document.ImgType ?? "Document",
  ToothNumbers: document.ToothNumbers ?? "",
  PrintHeading: document.PrintHeading ?? false,
});

export type MountInfo = Pick<
  Required<Mount>,
  | "DocCategory"
  | "DateCreated"
  | "ProvNum"
  | "Description"
  | "Note"
  | "ColorBack"
  | "ColorFore"
  | "ColorTextBack"
  | "FlipOnAcquire"
  | "AdjModeAfterSeries"
>;
export const mountInfo = (mount: Mount): MountInfo => ({
  DocCategory: mount.DocCategory ?? null,
  DateCreated: mount.DateCreated ?? null,
  ProvNum: mount.ProvNum ?? null,
  Description: mount.Description ?? "",
  Note: mount.Note ?? "",
  ColorBack: mount.ColorBack ?? 0,
  ColorFore: mount.ColorFore ?? 0,
  ColorTextBack: mount.ColorTextBack ?? 0,
  FlipOnAcquire: mount.FlipOnAcquire ?? false,
  AdjModeAfterSeries: mount.AdjModeAfterSeries ?? false,
});

/** Only what is different from what is stored. */
export function changed<Info extends object>(stored: Info, draft: Partial<Info>): Partial<Info> {
  const isNew = ([name, value]: [string, unknown]) => value !== stored[name as keyof Info];
  return Object.fromEntries(Object.entries(draft).filter(isNew)) as Partial<Info>;
}

/**
 * The saves for an image, one after another. The teeth go by themselves when nothing else has changed, as from the Windows app's Teeth
 * button, and when the slot gets them too, which only that save can do.
 */
export function imageSaves(
  stored: ImageInfo,
  draft: Partial<ImageInfo>,
  isForSlot: boolean,
): Schemas["DocumentChange"][] {
  const { ToothNumbers, ...others } = changed(stored, draft);
  const hasOthers = Object.keys(others).length > 0;
  const byThemselves = isForSlot || (ToothNumbers !== undefined && !hasOthers);
  const teeth = byThemselves
    ? [
        {
          ToothNumbers: ToothNumbers ?? stored.ToothNumbers,
          Reason: "Teeth" as const,
          ...(isForSlot && { SlotTeethToo: true }),
        },
      ]
    : [];
  const inInfo = ToothNumbers !== undefined && !byThemselves && { ToothNumbers };
  return [...(hasOthers ? [{ ...others, ...inInfo, Reason: "ItemInfo" as const }] : []), ...teeth];
}

// ---- Colors ----------------------------------------------------------------------------------------------------------------------------

export const isClear = (argb: number): boolean => argb >>> 24 === 0;
/** "#rrggbb" as the API has it: a whole number with a sign, and all of it dense. */
export const toArgb = (color: string): number => 0xff000000 | Number.parseInt(color.slice(1), 16) | 0;
/** What the API has for "clear" (Color.Transparent). */
export const CLEAR = 0x00ffffff;
