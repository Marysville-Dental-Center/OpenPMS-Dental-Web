// SPDX-License-Identifier: AGPL-3.0-or-later
// Pictures of texts: one is made small enough to be sent, and a received one goes to the chart's images (CommTextPicture, CrmTextPictureSave).
import type { Schemas } from "../../api/types";

const mostBytes = 50 * 1024 * 1024;
const mostPixels = 100_000_000;
const longestSide = 1600;
const qualities = [0.9, 0.8, 0.7, 0.6, 0.5, 0.4];
/** What can be chosen. */
export const pictureTypes = ["image/jpeg", "image/png", "image/gif", "image/bmp"];

/** Why a picture can't be used, for a person. */
export class NoPicture extends Error {}

const drawn = (canvas: HTMLCanvasElement, quality: number): Promise<Blob | null> =>
  new Promise((done) => canvas.toBlob(done, "image/jpeg", quality));

/**
 * As a JPEG of at most so many bytes: turned as the camera meant, on white where one could see through it, and with nothing of what the
 * camera wrote beside it, as where it was. First the quality goes down, then the size.
 */
export async function readyToSend(file: File, most: number): Promise<Blob> {
  if (!pictureTypes.includes(file.type))
    throw new NoPicture("This file can't be used as a picture: choose a JPEG, PNG, GIF or BMP.");
  if (file.size === 0 || file.size > mostBytes)
    throw new NoPicture("This file can't be used as a picture: it is empty or larger than 50 MB.");
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    throw new NoPicture("This file can't be read as a picture.");
  }
  try {
    if (bitmap.width * bitmap.height > mostPixels)
      throw new NoPicture("This picture is larger than 100 million pixels.");
    let scale = Math.min(1, longestSide / Math.max(bitmap.width, bitmap.height));
    for (let attempt = 0; attempt < 8; attempt += 1, scale *= 0.75) {
      const [width, height] = [bitmap.width, bitmap.height].map((side) => Math.max(1, Math.round(side * scale)));
      const canvas = Object.assign(document.createElement("canvas"), { width, height });
      const pen = canvas.getContext("2d");
      if (!pen) break;
      pen.fillStyle = "#fff";
      pen.fillRect(0, 0, canvas.width, canvas.height);
      pen.imageSmoothingQuality = "high";
      pen.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      for (const quality of qualities) {
        const made = await drawn(canvas, quality);
        if (made && made.size <= most) return made;
      }
    }
    throw new NoPicture("This picture can't be made small enough for the texting line.");
  } finally {
    bitmap.close();
  }
}

/** A text with its picture, as the API takes the two. */
export function withPicture(text: Schemas["CommTextSend"], picture: Blob): FormData {
  const form = new FormData();
  form.append("Text", new Blob([JSON.stringify(text)], { type: "application/json" }));
  form.append("Picture", picture, "picture.jpg");
  return form;
}

const endings: Readonly<Record<string, string>> = { "image/jpeg": ".jpg", "image/png": ".png", "image/gif": ".gif" };
export const endingOf = (picture: Blob): string | undefined => endings[picture.type.toLowerCase().split(";")[0] ?? ""];

const hex = (bytes: ArrayBuffer) =>
  Array.from(new Uint8Array(bytes), (one) => one.toString(16).padStart(2, "0")).join("");
/** The file as `uploadDocumentFile` takes it. Sent again it is the same one. */
export async function toImages(PatNum: number, picture: Blob): Promise<FormData> {
  const Extension = endingOf(picture);
  if (!Extension) throw new NoPicture("A picture of this type can't be saved.");
  const Sha256 = hex(await crypto.subtle.digest("SHA-256", await picture.arrayBuffer()));
  const form = new FormData();
  const about = { PatNum, Extension, FileKey: crypto.randomUUID(), Sha256 };
  form.append("Document", new Blob([JSON.stringify(about)], { type: "application/json" }));
  form.append("File", picture, `picture${Extension}`);
  return form;
}
