// SPDX-License-Identifier: AGPL-3.0-or-later
// Which copies of a stored sheet go to the patient's images, and into which categories. After FormSheetFillEdit and SheetAutoSaveImages of the
// Windows app.
import type { Operations } from "../../../api/types";
import { defsOf, type Lists } from "../../../app/lists";
import type { Opened } from "./draft";

export interface Copy {
  DocCategory: number;
  /** What its description begins with; its own number follows. */
  name: "PatientForm" | "LabSlipArchive";
}

/** Among the uses of an image category in Definitions are copies of sheets ("U") and of lab slips ("B"). */
const categoriesFor = (defs: Lists<"Defs">["Defs"], use: "U" | "B"): number[] =>
  defsOf(defs, "ImageCats").flatMap((one) => (one.ItemValue.includes(use) ? [one.DefNum] : []));

/**
 * `isChanged`: a save has just changed it. `isOutput`: it is printed, made a PDF or e-mailed, after which a lab slip is always filed. A sheet
 * that was filed as a PDF has its paper among the images already.
 */
export function copiesOf(
  { sheet, head }: Opened,
  { Defs, SheetDefs }: Lists<"Defs" | "SheetDefs">,
  { isChanged, isOutput }: { isChanged: boolean; isOutput: boolean },
): readonly Copy[] {
  if (!head.PatNum || sheet.DocNum) return [];
  const archive = isOutput && sheet.SheetType === "LabSlip" ? categoriesFor(Defs, "B") : [];
  const layout = SheetDefs.find((one) => one.SheetDefNum === sheet.SheetDefNum);
  const usual = isChanged && layout?.AutoCheckSaveImage ? categoriesFor(Defs, "U") : [];
  const own = layout?.AutoCheckSaveImageDocCategory;
  const isOwn = defsOf(Defs, "ImageCats").some(({ DefNum }) => DefNum === own);
  const forms = usual.length > 0 && own && isOwn ? [own] : usual;
  return [
    ...archive.map((DocCategory): Copy => ({ DocCategory, name: "LabSlipArchive" })),
    ...forms.map((DocCategory): Copy => ({ DocCategory, name: "PatientForm" })),
  ];
}

const hex = (bytes: ArrayBuffer) =>
  Array.from(new Uint8Array(bytes), (one) => one.toString(16).padStart(2, "0")).join("");

/** The file as `uploadDocumentFile` takes it. Sent again with the same `FileKey` it is the same file. */
export async function formOf(PatNum: number, file: Blob, FileKey: string, { name }: Copy): Promise<FormData> {
  const Sha256 = hex(await crypto.subtle.digest("SHA-256", await file.arrayBuffer()));
  const about = { PatNum, Extension: ".pdf", FileKey, Sha256, Label: name, Origin: "Sheet" };
  const form = new FormData();
  form.append("Document", new Blob([JSON.stringify(about)], { type: "application/json" }));
  form.append("File", file, "sheet.pdf");
  return form;
}

export const recordOf = (
  stored: Operations["uploadDocumentFile"]["Answer"],
  { DocCategory, name }: Copy,
): Operations["createDocument"]["Body"] => ({
  PatNum: stored.PatNum,
  DocCategory,
  FileName: stored.FileName,
  Sha256: stored.Sha256,
  ImgType: "Document",
  Description: `${name}{DocNum}`,
  FillDocNum: true,
  Origin: "Sheet",
});
