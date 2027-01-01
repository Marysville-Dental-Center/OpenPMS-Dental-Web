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

/** getMountView, as far as the layout goes. */
export interface MountAnswer {
  Mount: {
    MountNum?: number;
    PatNum?: number | null;
    Description?: string;
    Width?: number;
    Height?: number;
    ColorBack?: number;
    ColorFore?: number;
    ColorTextBack?: number;
  };
  Items: readonly MountSlot[];
  Guides: readonly { MountItemNum?: number | null; GuideLabel?: string; IsMirror?: boolean }[];
  Documents: readonly { Document: MountedDocument; ETag: string; Adjustments?: object | null }[];
}

export interface MountSlot {
  MountItemNum?: number;
  Xpos?: number;
  Ypos?: number;
  /** From 1: a place for a picture. 0: a text. -1: a picture that is beside the mount. */
  ItemOrder?: number;
  Width?: number;
  Height?: number;
  ToothNumbers?: string;
  TextShowing?: string;
  FontSize?: number;
}

export interface MountedDocument {
  DocNum?: number;
  PatNum?: number | null;
  Description?: string;
  MountItemNum?: number | null;
  ToothNumbers?: string;
  IsFlipped?: boolean;
  DegreesRotated?: number;
  CropX?: number;
  CropY?: number;
  CropW?: number;
  CropH?: number;
  /** The crop is measured the old way; prepareDocumentImage turns it into the new one. */
  IsCropOld?: boolean;
}
