// SPDX-License-Identifier: AGPL-3.0-or-later
// What these parts need of the API's answers, by the API's own names. The whole shapes come from api/types.ts as soon as the operations
// are on its list (docs/pages/images.md); they fit in here without a change.

/** A row of `Images` in getImagesModule: a document that is in no mount, or a mount. */
export interface ImageRow {
  DocNum?: number;
  MountNum?: number;
  Description: string;
  DateCreated: string | null;
  ImgType?: "Document" | "Radiograph" | "Photo" | "File" | "Attachment";
  FileName?: string;
  IsSigned?: boolean;
  /** Left out when the file store didn't say so in time. */
  HasSmallPicture?: boolean;
  SmallPictureVersion?: string;
}
