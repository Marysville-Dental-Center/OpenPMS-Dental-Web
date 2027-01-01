// SPDX-License-Identifier: AGPL-3.0-or-later
// A whole image or mount of the list, as it is deleted or goes to another patient: what the question says, and what the page then forgets.
// After the Windows app (ControlImageDisplay.cs, ToolBarDelete_Click and DeleteDocument; ControlImages.cs, ToolBarMoveToPatient_Click).
import type { QueryClient } from "@tanstack/react-query";
import { type Answer, ask } from "../../../api/client";
import type { Schemas } from "../../../api/types";
import { troubleOf } from "../../../app/problems";
import type { Rights } from "../../../app/rights";
import { isInDoubt } from "../../../app/saving";
import { blockedText } from "../../../ui/Button";
import { shortDate } from "../../../ui/dates";
import { fileKindOf, type ImageRow, kindOf } from "../answers";
import { dayOf } from "../categories";
import { toDelete, toDeleteMount } from "./rights";

/** As it is stored now: the versions that a save has to name, and all that goes along. */
export type Whole =
  | { is: "image"; row: ImageRow; view: Schemas["DocumentView"] }
  | { is: "mount"; row: ImageRow; view: Schemas["MountView"] };

export async function readWhole(row: ImageRow): Promise<Whole> {
  if (row.MountNum !== undefined)
    return { is: "mount", row, view: (await ask("getMountView", { Path: { MountNum: row.MountNum } })).data };
  return { is: "image", row, view: (await ask("getDocumentView", { Path: { DocNum: row.DocNum ?? 0 } })).data };
}

export const patientOf = (whole: Whole): number | null | undefined =>
  whole.is === "mount" ? whole.view.Mount.PatNum : whole.view.Document.PatNum;
export const imagesOf = (whole: Whole): readonly Schemas["DocumentShown"][] =>
  whole.is === "mount" ? whole.view.Documents : [whole.view];
export const seenOf = ({ Document, ETag }: Schemas["DocumentShown"]): Schemas["ImageSeen"] => ({
  DocNum: Document.DocNum ?? 0,
  ETag,
});

/** Why it can't be done with what is stored now. Nothing: it can. */
export const whyNotGone = (whole: Whole, missing: Rights["missing"]): string | undefined =>
  blockedText(
    whole.is === "mount"
      ? toDeleteMount(
          missing,
          whole.view.Mount,
          whole.view.Documents.map(({ Document }) => Document),
        )
      : toDelete(missing, whole.view.Document),
  );

// ---- Words -----------------------------------------------------------------------------------------------------------------------------

/** '"Tooth 14" of 06/18/2026' */
export const nameOfRow = (row: ImageRow): string =>
  [row.Description ? `"${row.Description}"` : kindOf(row), shortDate(dayOf(row))].filter(Boolean).join(" of ");
/** What one calls it in a sentence. */
export const wordOf = (row: ImageRow): string =>
  row.MountNum !== undefined ? "mount" : fileKindOf(row) === "picture" ? "image" : "document";

const count = (number: number, one: string) => (number === 1 ? `1 ${one}` : `${number} ${one}s`);

/** The other images of 16-bit pairs that go along, although the list doesn't say so. */
export function partnersOf(whole: Whole): number {
  const inIt = new Set(imagesOf(whole).map(({ Document }) => Document.DocNum));
  return imagesOf(whole).filter(({ Pair }) => Pair && !Pair.IsGone && !inIt.has(Pair.DocNum)).length;
}
/** "with its 17 images", "with the 16-bit original". */
export function alongWords(whole: Whole): string {
  const partners = partnersOf(whole);
  if (whole.is === "image") {
    const { Pair } = whole.view;
    return partners === 0 ? "" : `with its ${Pair?.Is === "Original" ? "16-bit original" : "display image"}`;
  }
  const images = imagesOf(whole).length;
  if (images === 0) return "without any image";
  return [`with its ${count(images, "image")}`, partners > 0 && `and ${count(partners, "other image")} of their pairs`]
    .filter(Boolean)
    .join(" ");
}

export function deleteQuestion(whole: Whole): { title: string; text: string } {
  const { row } = whole;
  const along = alongWords(whole);
  const isSigned = imagesOf(whole).some(({ Document }) => Document.Signature);
  const signed = !isSigned ? "" : whole.is === "image" ? " It is signed." : " Of its images one or more are signed.";
  const text = `${[nameOfRow(row), along].filter(Boolean).join(" ")} will be gone for good.${signed}`;
  if (whole.is === "image") return { title: `Permanently delete this ${wordOf(row)}?`, text };
  return {
    title: imagesOf(whole).length === 0 ? "Delete the empty mount?" : "Delete the entire mount and all images?",
    text,
  };
}

/** Never sent again by itself: who reads this looks first whether it is still there. */
export function refusedWords(error: unknown, done: "deleted" | "moved" | "split"): string {
  if (isInDoubt(error))
    return `It may have been ${done}: the answer was lost. Look whether it still stands in the list before you try again.`;
  const { title, text } = troubleOf(error);
  return `Not ${done}. ${title}. ${text}`.trim();
}

// ---- What the page remembers -----------------------------------------------------------------------------------------------------------

/**
 * Takes everything of these images and of the mount out of memory: what was read of them, their pictures, and their rows in the list of the
 * patient whose they were. What still shows is read anew.
 */
export function forgetImages(memory: QueryClient, patNum: number, docNums: readonly number[], mountNum: number | null) {
  const gone = new Set(docNums);
  const isGone = ({ DocNum, MountNum }: { DocNum?: number; MountNum?: number }) =>
    (DocNum !== undefined && gone.has(DocNum)) || (MountNum !== undefined && MountNum === mountNum);
  for (const query of memory.getQueryCache().getAll()) {
    const { queryKey } = query;
    const [name, inputs] = queryKey as [string, unknown];
    const path = (inputs as { Path?: Record<string, number> } | undefined)?.Path;
    const held = (query.state.data as Answer<Schemas["MountView"]> | undefined)?.data;
    const isPicture = name === "full picture" && gone.has(inputs as number);
    // Also the mount that stays and held the other image of a pair.
    const isMount = name === "getMountView" && held?.Documents.some(({ Document }) => isGone(Document));
    if (isPicture || isMount || (path && isGone(path))) {
      if (query.isActive()) void memory.resetQueries({ queryKey, exact: true });
      else memory.removeQueries({ queryKey, exact: true });
    } else if (name === "getImagesModule" && path?.PatNum === patNum) {
      memory.setQueryData<Answer<Schemas["ImagesModule"]>>(queryKey, (old) => {
        if (!old) return old;
        const { Chosen: _, MountedImages: __, Images = [], ...module } = old.data;
        // Without its version, as no server has sent it so.
        return { ...old, etag: null, data: { ...module, Images: Images.filter((row) => !isGone(row)) } };
      });
      void memory.invalidateQueries({ queryKey, exact: true });
    }
  }
}
/** The list of whom they belong to now. */
export const listIsOld = (memory: QueryClient, patNum: number): void =>
  void memory.invalidateQueries({
    predicate: ({ queryKey: [name, inputs] }) =>
      name === "getImagesModule" && (inputs as { Path?: { PatNum?: number } }).Path?.PatNum === patNum,
  });
