// SPDX-License-Identifier: AGPL-3.0-or-later
// Which images of a patient can go with an e-mail, under which name, and what a file is that came with one.
import type { Operations, Schemas } from "../../../api/types";

type Row = Schemas["ImagesModuleRow"];
export type Attachable = Row & { DocNum: number };

const pictures = /\.(?:jpe?g|png|gif|bmp|tiff?)$/i;

/** As in the Windows app: pictures, photos, radiographs and PDFs. Mounts can't be attached by the API. */
export const canAttach = (row: Row): row is Attachable =>
  row.DocNum !== undefined &&
  (row.ImgType === "Photo" ||
    row.ImgType === "Radiograph" ||
    /\.pdf$/i.test(row.FileName ?? "") ||
    pictures.test(row.FileName ?? ""));

/** A PDF keeps its name; of anything else the API makes a picture. */
export function attachedName({ FileName, DocNum }: Attachable): string {
  const name = FileName || `image${DocNum}`;
  return /\.pdf$/i.test(name) ? name : `${name.replace(/\.[^.]*$/, "")}.jpg`;
}

/** By how it begins, whatever it calls itself. Only these are shown; a page or a drawing that could run something is none of them. */
export async function kindOf(
  file: Blob,
): Promise<"pdf" | "image/png" | "image/jpeg" | "image/gif" | "image/bmp" | null> {
  const head = String.fromCharCode(...new Uint8Array(await file.slice(0, 1024).arrayBuffer()));
  if (head.includes("%PDF-")) return "pdf";
  if (head.startsWith("\x89PNG\r\n")) return "image/png";
  if (head.startsWith("\xff\xd8\xff")) return "image/jpeg";
  if (/^GIF8[79]a/.test(head)) return "image/gif";
  return head.startsWith("BM") ? "image/bmp" : null;
}

const hex = (bytes: ArrayBuffer) =>
  Array.from(new Uint8Array(bytes), (one) => one.toString(16).padStart(2, "0")).join("");

export const sha256Of = async (file: Blob): Promise<string> =>
  hex(await crypto.subtle.digest("SHA-256", await file.arrayBuffer()));

/** A file from this computer, as `uploadEmailAttach` takes it. */
export async function attachForm(file: File): Promise<Operations["uploadEmailAttach"]["Body"]> {
  const attach = {
    DisplayedFileName: file.name.slice(-255),
    FileKey: crypto.randomUUID(),
    Sha256: await sha256Of(file),
  };
  const form = new FormData();
  form.append("Attach", new Blob([JSON.stringify(attach)], { type: "application/json" }));
  form.append("File", file);
  return form;
}
