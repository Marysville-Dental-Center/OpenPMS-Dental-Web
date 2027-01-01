// SPDX-License-Identifier: AGPL-3.0-or-later
// What the server has for taking the same views again, with the feature `ImageShares`. These shapes stand here by hand until the specification that
// api/types.ts is made from has them; an earlier server doesn't list the feature, and then nothing of this is asked for.
import { api } from "../../../api/client";
import type { Operations, Schemas } from "../../../api/types";

export const feature = { path: "/imageshares", feature: "ImageShares" } as const;

/** A view to take again (`ImageViewToTake`). They come in the order in which they were taken last time. */
export interface ViewToTake {
  /** The earlier image. */
  DocNum: number;
  /** The slot's text, the teeth or the image's own description. */
  Label: string;
  DocCategory: number;
  DateCreated: string | null;
  /** The layout that the earlier one was taken into, when it is known and still there, and the slot. */
  MountDefNum?: number;
  ItemOrder?: number;
  ToothNumbers?: string;
  /** It was taken in a mirror. */
  IsFlipped: boolean;
  /** The earlier image's own turn to the right, which `Drawn` = `View` leaves out. */
  DegreesRotated?: number;
}

/** The part `Capture` of the Imaging module. An earlier server leaves `Views` out. */
export const viewsIn = (module: Schemas["ImagesModule"]): readonly ViewToTake[] =>
  (module.Capture as { Views?: readonly ViewToTake[] } | undefined)?.Views ?? [];

/** The earlier image as it was taken: not cropped and not turned, and flipped only where its record says so. */
export function earlierPicture(docNum: number, patNum: number, signal: AbortSignal): Promise<Blob> {
  const Query = { PatNum: patNum, Drawn: "View", Longest: 1280 } as Operations["getDocumentFile"]["Query"] & object;
  return api("getDocumentFile", { Path: { DocNum: docNum }, Query }, { signal, background: true });
}
