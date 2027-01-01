// SPDX-License-Identifier: AGPL-3.0-or-later
// Save PDF to Images: the paper as it is now, filed among the patient's images in the category for statements (FormRpServiceDateView.cs,
// butSavePDFToImages_Click). First the file, then its record. Each has a key of its own, and when an answer is lost only that very step goes again,
// by a person (app/doubt.tsx). So there is one document.
import { useState } from "react";
import type { Operations } from "../../api/types";
import { useNow } from "../../app/clock";
import { readWholePaper } from "../../app/files";
import { defsOf, type Lists } from "../../app/lists";
import { useTell } from "../../app/notice";
import { troubleOf } from "../../app/problems";
import { isInDoubt, useSave } from "../../app/saving";
import type { Day } from "../../ui/dates";

/** The first image category that is used for statements. */
export const statementCategory = (defs: Lists<"Defs">["Defs"]): number | undefined =>
  defsOf(defs, "ImageCats").find(({ ItemValue }) => ItemValue.includes("S"))?.DefNum;

/** As the program calls it: "ServiceDateView", the document's number, and the day as 2027_1_5. */
export const descriptionOn = (day: Day): string => `ServiceDateView{DocNum}${day.split("-").map(Number).join("_")}`;

const hex = (bytes: ArrayBuffer) =>
  Array.from(new Uint8Array(bytes), (one) => one.toString(16).padStart(2, "0")).join("");

async function formOf(PatNum: number, file: Blob, FileKey: string): Promise<FormData> {
  const Sha256 = hex(await crypto.subtle.digest("SHA-256", await file.arrayBuffer()));
  const about = { PatNum, Extension: ".pdf", FileKey, Sha256, Label: "ServiceDateView", Origin: "ServiceDateView" };
  const form = new FormData();
  form.append("Document", new Blob([JSON.stringify(about)], { type: "application/json" }));
  form.append("File", file, "service-dates.pdf");
  return form;
}

/** For a save without an answer: both steps are one to whoever waits. */
const words = { record: "the PDF", words: { done: "saved", again: "Save again" } };

export function useSavePdf(PatNum: number, defs: Lists<"Defs">["Defs"]) {
  const { save: upload } = useSave("uploadDocumentFile", words);
  const { save: create } = useSave("createDocument", words);
  const { save: discard } = useSave("discardDocumentFile", { hasOwnRule: true });
  const { day } = useNow();
  const tell = useTell();
  const [isSaving, setSaving] = useState(false);

  const file = async (choices: { Family: boolean; Details: boolean }, DocCategory: number): Promise<void> => {
    const FileKey = crypto.randomUUID();
    // A file that nobody records would become a document after a day.
    const takeBack = () => void discard({ Body: { FileKey } });
    const form = await formOf(PatNum, await readWholePaper({ ServiceDates: PatNum, ...choices }), FileKey);
    const stored = await upload({ Body: form });
    if (!stored.ok) {
      if (isInDoubt(stored.error)) takeBack();
      throw stored.error;
    }
    const record: Operations["createDocument"]["Body"] = {
      PatNum: stored.data.PatNum,
      DocCategory,
      FileName: stored.data.FileName,
      Sha256: stored.data.Sha256,
      ImgType: "Document",
      Description: descriptionOn(day),
      FillDocNum: true,
      Origin: "ServiceDateView",
    };
    const made = await create({ Body: record });
    if (made.ok) return;
    // Perhaps it is recorded: then the file stays.
    if (!isInDoubt(made.error)) takeBack();
    throw made.error;
  };

  const savePdf = async (choices: { Family: boolean; Details: boolean }) => {
    const category = statementCategory(defs);
    if (category === undefined) return tell({ kind: "warning", text: "No image category set for Statements." });
    setSaving(true);
    try {
      await file(choices, category);
      tell({ kind: "done", text: "PDF saved successfully." });
    } catch (error) {
      const { title, text } = troubleOf(error);
      tell({ kind: "danger", text: ["The PDF could not be saved to Images", title, text].filter(Boolean).join(". ") });
    }
    setSaving(false);
  };
  return { savePdf, isSaving };
}
