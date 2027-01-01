// SPDX-License-Identifier: AGPL-3.0-or-later
// Save to Images: the picture of the chart as a document of the patient, in the category that the practice has for tooth charts.
import type { Operations } from "../../api/types";
import { defsOf, type Lists } from "../../app/lists";

/** The first category that is meant for tooth charts ("T" among its uses). */
export const toothChartCategory = (defs: Lists<"Defs">["Defs"]): number | null =>
  defsOf(defs, "ImageCats").find((def) => def.ItemValue.includes("T"))?.DefNum ?? null;

const hex = (bytes: ArrayBuffer) =>
  Array.from(new Uint8Array(bytes), (one) => one.toString(16).padStart(2, "0")).join("");

/** The file and what it is, as `uploadDocumentFile` takes them. `FileKey` stays the same for the same picture, so it is never kept twice. */
export async function pictureForm(PatNum: number, picture: Blob, FileKey: string): Promise<FormData> {
  const Sha256 = hex(await crypto.subtle.digest("SHA-256", await picture.arrayBuffer()));
  const document = { PatNum, Extension: ".png", FileKey, Sha256, Origin: "PerioChart" };
  const form = new FormData();
  form.append("Document", new Blob([JSON.stringify(document)], { type: "application/json" }));
  form.append("File", picture, "perio.png");
  return form;
}

type Stored = Operations["uploadDocumentFile"]["Answer"];
export const pictureRecord = (stored: Stored, DocCategory: number): Operations["createDocument"]["Body"] => ({
  PatNum: stored.PatNum,
  DocCategory,
  FileName: stored.FileName,
  ImgType: "Photo",
  Sha256: stored.Sha256,
  Origin: "PerioChart",
});
