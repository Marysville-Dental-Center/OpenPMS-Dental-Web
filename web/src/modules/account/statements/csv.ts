// SPDX-License-Identifier: AGPL-3.0-or-later
// "Export as CSV": the entries of a statement as a file among the patient's images, as the Windows app files it (BillingReads.FileCsv).
import { ask } from "../../../api/client";
import { useSave } from "../../../app/saving";
import type { Lists } from "../lists";

const hex = (bytes: ArrayBuffer) =>
  Array.from(new Uint8Array(bytes), (one) => one.toString(16).padStart(2, "0")).join("");

/** Where statements are filed ("S" among its uses), else the first one that shows. */
export function categoryOf(lists: Pick<Lists, "defs">): number | null {
  const shown = lists.defs("ImageCats").filter((one) => !one.IsHidden);
  return (shown.find(({ ItemValue }) => ItemValue.includes("S")) ?? shown[0])?.DefNum ?? null;
}

/** Nobody set up where it can be filed. */
export class NoFolder extends Error {}
export const noFolder = "No category of images is set up for it. Add one in Setup, Definitions, Image Categories.";

export function useCsv(lists: Lists | undefined) {
  const { save: upload } = useSave("uploadDocumentFile", { hasOwnRule: true });
  const { save: create } = useSave("createDocument", { hasOwnRule: true });
  /** The number of its document. Throws what went wrong. */
  return async (StatementNum: number, ExcludeTransfers: boolean): Promise<number> => {
    const category = lists && categoryOf(lists);
    if (!category) throw new NoFolder(noFolder);
    const [window, { data: file }] = await Promise.all([
      ask("getStatementEdit", { Path: { StatementNum } }),
      ask("getStatementCsv", { Path: { StatementNum }, Query: { ExcludeTransfers } }),
    ]);
    const { Statement, Patient } = window.data;
    const Sha256 = hex(await crypto.subtle.digest("SHA-256", await file.arrayBuffer()));
    const form = new FormData();
    const about = {
      PatNum: Statement.PatNum,
      Extension: ".csv",
      FileKey: crypto.randomUUID(),
      Sha256,
      Origin: "StatementCsv",
    };
    form.append("Document", new Blob([JSON.stringify(about)], { type: "application/json" }));
    form.append("File", file, "Statement.csv");
    const stored = await upload({ Body: form });
    if (!stored.ok) throw stored.error;
    const made = await create({
      Body: {
        PatNum: stored.data.PatNum,
        DocCategory: category,
        FileName: stored.data.FileName,
        Sha256: stored.data.Sha256,
        ImgType: "Document",
        Description: `${Patient?.LName ?? ""}${Patient?.FName ?? ""}${Statement.DocNum ?? 0}.csv`,
        Origin: "StatementCsv",
      },
    });
    if (!made.ok) throw made.error;
    return made.data.DocNum ?? 0;
  };
}
