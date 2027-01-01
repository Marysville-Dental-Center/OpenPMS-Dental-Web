// SPDX-License-Identifier: AGPL-3.0-or-later
// What was written, on the practice's own letter: printed, or kept with the patient. After DocumentWindows.cs of the Windows app.
import { type ReactNode, useRef } from "react";
import { ask } from "../../../api/client";
import type { Operations } from "../../../api/types";
import { readWholePaper } from "../../../app/files";
import { handOver, isKeptAsPdf, letterLayout, withBody } from "../../../app/letters/body";
import { type Sheet, storedOf } from "../../../app/letters/many";
import { useLists } from "../../../app/lists";
import { isInDoubt, useSave } from "../../../app/saving";
import { usePrintSheets } from "../../../app/sheets/usePrintSheets";
import type { Day } from "../../../ui/dates";
import { NotDone } from "./words";

const hex = (bytes: ArrayBuffer) =>
  Array.from(new Uint8Array(bytes), (one) => one.toString(16).padStart(2, "0")).join("");

/** `about`: what the letter's layout is filled with beside the patient. */
export function useLetter(
  PatNum: number,
  type: "PatientLetter" | "ReferralLetter",
  about: { ReferralNum?: number; ProvNum?: number } = {},
): {
  isThere: boolean;
  print: (text: string, today: Day) => Promise<void>;
  /** As a letter of the patient, and as a PDF among the images, which is described so. */
  keep: (text: string, Description: string, DocCategory: number) => Promise<void>;
  /** The page that fills the letter, with the text in it. Nothing is stored before Save there. */
  address: (text: string) => string;
  paper: ReactNode;
} {
  const { lists } = useLists("SheetDefs", "SheetFieldDefs");
  const { put, paper } = usePrintSheets();
  const { save: note } = useSave("logPrinting", { hasOwnRule: true });
  const { save: store } = useSave("createSheets", { hasOwnRule: true });
  const { save: upload } = useSave("uploadDocumentFile", { hasOwnRule: true });
  const { save: create } = useSave("createDocument", { hasOwnRule: true });
  const { save: discard } = useSave("discardDocumentFile", { hasOwnRule: true, isAside: true });
  /** The letter that is stored already, when filing it went wrong after that. */
  const kept = useRef<{ text: string; SheetNum: number } | null>(null);

  const layout = letterLayout(type, lists);
  const names = { PatientLetter: "Visit Summary", ReferralLetter: "Referral Letter" } as const;
  const filled = async (text: string): Promise<Sheet> => {
    const { data } = await ask("fillSheet", { Body: { ...layout, PatNum, ...about } });
    return withBody({ ...data, Sheet: { ...data.Sheet, Description: names[type] } }, text);
  };

  return {
    isThere: lists !== undefined,
    paper,
    print: async (text, today) => {
      const sheet = await filled(text);
      const Body = {
        ...{ Kind: "Sheet", Action: "Printed", Date: today, PatNum },
        ...("SheetDefNum" in layout
          ? layout
          : { Name: type === "PatientLetter" ? "Patient Letter" : "Referral Letter" }),
      } as Operations["logPrinting"]["Body"];
      const noted = await note({ Body });
      if (!noted.ok) throw noted.error;
      await put([sheet]);
    },
    keep: async (text, Description, DocCategory) => {
      if (kept.current?.text !== text) {
        const sheet = await filled(text);
        if (isKeptAsPdf(sheet))
          throw new NotDone("This letter has a tooth chart or a table. Open the letter and save it there.");
        const stored = await store({ Body: storedOf(sheet) });
        if (!stored.ok) throw stored.error;
        kept.current = { text, SheetNum: stored.data.SheetNums[0] ?? 0 };
      }
      const file = await readWholePaper({ StoredSheet: kept.current.SheetNum });
      const Sha256 = hex(await crypto.subtle.digest("SHA-256", await file.arrayBuffer()));
      const FileKey = crypto.randomUUID();
      const about = { PatNum, Extension: ".pdf", FileKey, Sha256 };
      const form = new FormData();
      form.append("Document", new Blob([JSON.stringify(about)], { type: "application/json" }));
      form.append("File", file, `${names[type].toLowerCase().replace(" ", "-")}.pdf`);
      const given = await upload({ Body: form });
      if (!given.ok) throw given.error;
      const { FileName } = given.data;
      const made = await create({
        Body: {
          ...{ PatNum, DocCategory, FileName, Sha256: given.data.Sha256, ImgType: "Document" },
          Description,
        },
      });
      if (made.ok) return;
      // A file that nobody records or takes back would become a document after a day.
      if (!isInDoubt(made.error)) void discard({ Body: { FileKey } });
      throw made.error;
    },
    address: (text) => {
      const numbers = { PatNum, ...layout, ...about, Body: handOver(text) };
      const search = Object.entries(numbers).map(([name, value]) => [name, String(value)]);
      return `/forms/0?${new URLSearchParams(search)}`;
    },
  };
}
