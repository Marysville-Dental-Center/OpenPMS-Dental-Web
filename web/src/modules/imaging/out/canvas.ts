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

/** So many rows at a time, as a large picture takes much memory. */
const ROWS = 256;

/** Whether two files show the same, point by point. The clipboard gives a picture back in a file of its own making. */
export async function isSamePicture(one: Blob, other: Blob): Promise<boolean> {
  const pictures = await Promise.all([readPicture(one), readPicture(other)]);
  try {
    const [{ width, height }, second] = pictures;
    if (width !== second.width || height !== second.height) return false;
    const pen = Object.assign(document.createElement("canvas"), { width, height: ROWS }).getContext("2d", {
      willReadFrequently: true,
    });
    if (!pen) return false;
    for (let top = 0; top < height; top += ROWS) {
      const [a, b] = pictures.map((picture) => {
        pen.clearRect(0, 0, width, ROWS);
        pen.drawImage(picture, 0, -top);
        return new Uint32Array(pen.getImageData(0, 0, width, ROWS).data.buffer);
      });
      if (!a?.every((point, at) => point === b?.[at])) return false;
    }
    return true;
  } finally {
    for (const picture of pictures) picture.close();
  }
}
