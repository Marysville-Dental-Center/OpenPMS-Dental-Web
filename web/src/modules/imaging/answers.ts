// SPDX-License-Identifier: AGPL-3.0-or-later
// What these parts need of the API's answers.
import type { Schemas } from "../../api/types";

/** A row of `Images` in getImagesModule: a document that is in no mount, or a mount. */
export type ImageRow = Schemas["ImagesModuleRow"];
export type MountSlot = Schemas["MountItem"];
/**
 * What a text in a mount says. `TextFilled` has the patient's name and the like in their places; only a later version of the API sends it. Until
 * then the text shows as it is stored, with the names of its fields.
 */
export const wordsOf = (text: MountSlot & { TextFilled?: string }): string => text.TextFilled ?? text.TextShowing ?? "";
export type MountedDocument = Schemas["Document"];

/** getMountView, as far as the layout goes. */
export type MountAnswer = Pick<Schemas["MountView"], "Mount" | "Items" | "Guides"> & {
  Documents: readonly (Pick<Schemas["DocumentShown"], "Document" | "ETag"> &
    Partial<Pick<Schemas["DocumentShown"], "Adjustments">>)[];
};

/** One name for a document or a mount; their numbers are counted apart. */
export function keyOf(row: Pick<ImageRow, "DocNum" | "MountNum">): string {
  return row.MountNum === undefined ? `document ${row.DocNum}` : `mount ${row.MountNum}`;
}

/** What a click on a file opens, by its ending. The pictures are those that the Windows app opens in its viewer. */
export type FileKind = "picture" | "pdf" | "video" | "other" | "none";

export function fileKindOf({
  FileName = "",
  ImgType,
}: {
  FileName?: string;
  ImgType?: Schemas["ImageType"];
}): FileKind {
  if (!FileName) return "none";
  const ending = endingOf(FileName);
  if (ending === "pdf") return "pdf";
  if (/^(bmp|dcm|dicom|gif|jpe?g|png|tiff?)$/.test(ending) || (!ending && ImgType === "Radiograph")) return "picture";
  return /^(mp4|m4v|mov|avi|wmv|webm|mkv|mpe?g)$/.test(ending) ? "video" : "other";
}

const endingOf = (fileName: string) => /\.([a-z0-9]{1,5})$/i.exec(fileName)?.[1]?.toLowerCase() ?? "";

/** What a row is, in a word. */
export function kindOf(row: ImageRow): string {
  if (row.MountNum !== undefined) return "Mount";
  const ending = endingOf(row.FileName ?? "").toUpperCase();
  if (ending === "PDF") return "PDF";
  if (row.ImgType === "Radiograph") return "X-ray";
  if (row.ImgType === "Photo") return "Photo";
  return ending && row.ImgType !== "Document" ? `${ending} file` : "Document";
}
