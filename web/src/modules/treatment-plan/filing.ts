// SPDX-License-Identifier: AGPL-3.0-or-later
// A copy of a printed or e-mailed plan for the patient's images: one for each category that the practice has marked for treatment plans. After
// ControlTreat.SaveTPAsDocument of the Windows app. A signed plan whose paper is filed has its copy already.
import { useRef } from "react";
import { isFiled } from "../../app/files";
import { useTell } from "../../app/notice";
import { troubleOf } from "../../app/problems";
import { isInDoubt, useSave } from "../../app/saving";

const Origin = "TreatPlan" as const;
const name = "TPArchive";

const hex = (bytes: ArrayBuffer) =>
  Array.from(new Uint8Array(bytes), (one) => one.toString(16).padStart(2, "0")).join("");

/** The file as `uploadDocumentFile` takes it. Sent again with the same `FileKey` it is the same file. */
async function formOf(PatNum: number, file: Blob, FileKey: string): Promise<FormData> {
  const Sha256 = hex(await crypto.subtle.digest("SHA-256", await file.arrayBuffer()));
  const about = { PatNum, Extension: ".pdf", FileKey, Sha256, Label: name, Origin };
  const form = new FormData();
  form.append("Document", new Blob([JSON.stringify(about)], { type: "application/json" }));
  form.append("File", file, "treatment-plan.pdf");
  return form;
}

/** `file(paper)`: the same paper is filed once, however often it is printed. */
export function useFiling(PatNum: number, categories: readonly number[]): (paper: Blob) => Promise<void> {
  const { save: upload } = useSave("uploadDocumentFile", { hasOwnRule: true, isAside: true });
  const { save: create } = useSave("createDocument", { hasOwnRule: true, isAside: true });
  const { save: discard } = useSave("discardDocumentFile", { hasOwnRule: true, isAside: true });
  const tell = useTell();
  const filed = useRef(new WeakSet<Blob>());

  const one = async (paper: Blob, DocCategory: number) => {
    const FileKey = crypto.randomUUID();
    const stored = await upload({ Body: await formOf(PatNum, paper, FileKey) });
    if (!stored.ok) throw stored.error;
    const { FileName, Sha256 } = stored.data;
    const made = await create({
      Body: {
        PatNum: stored.data.PatNum,
        DocCategory,
        FileName,
        Sha256,
        ImgType: "Document",
        Description: `${name}{DocNum}`,
        FillDocNum: true,
        Origin,
      },
    });
    if (made.ok) return;
    // A file that nobody records or takes back would become a document after a day.
    if (!isInDoubt(made.error)) void discard({ Body: { FileKey } });
    throw made.error;
  };
  return async (paper) => {
    if (isFiled(paper) || filed.current.has(paper)) return;
    filed.current.add(paper);
    for (const DocCategory of categories)
      try {
        await one(paper, DocCategory);
      } catch (error) {
        const { title, text } = troubleOf(error);
        const head = isInDoubt(error)
          ? "It isn't known whether the copy of the plan is in the patient's images"
          : "The copy of the plan isn't in the patient's images";
        tell({ kind: "danger", text: `${head}. ${title}. ${text}`.replaceAll("..", ".").trim() });
        return;
      }
  };
}
