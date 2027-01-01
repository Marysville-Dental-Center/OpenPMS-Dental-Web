// SPDX-License-Identifier: AGPL-3.0-or-later
// The sheet on which a picture is drawn that leaves the program, and the file that is made of it.
import { tiffOf } from "./tiff";

/** What Export, Copy and Print make. */
export type FileType = "image/jpeg" | "image/png" | "image/tiff";

export interface Sheet {
  pen: CanvasRenderingContext2D;
  width: number;
  height: number;
  toFile: (type: FileType) => Promise<Blob>;
}

/** As the Windows app writes a JPEG (ControlImageDisplay.cs, ToolBarExport_Click: quality 90). */
const QUALITY = 0.9;
const TOO_LARGE = "This is too large for the browser.";

export function newSheet(width: number, height: number): Sheet {
  const canvas = Object.assign(document.createElement("canvas"), { width, height });
  const pen = canvas.getContext("2d");
  if (!pen) throw new Error(TOO_LARGE);
  pen.imageSmoothingQuality = "high";
  const toFile = async (type: FileType) => {
    if (type === "image/tiff") return tiffOf(pen.getImageData(0, 0, width, height));
    const file = await new Promise<Blob | null>((done) => canvas.toBlob(done, type, QUALITY));
    if (!file) throw new Error(TOO_LARGE);
    return file;
  };
  return { pen, width, height, toFile };
}

/** How a camera was held isn't applied, as the record has that already (docs/web-server.md, "Pictures"). */
export const readPicture = (file: Blob): Promise<ImageBitmap> => createImageBitmap(file, { imageOrientation: "none" });
