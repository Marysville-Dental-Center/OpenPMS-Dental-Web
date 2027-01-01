// SPDX-License-Identifier: AGPL-3.0-or-later
// The summary on the practice's own letter: printed, or kept with the patient. After DocumentWindows.cs of the Windows app. The text goes in last, so
// that nothing in it is read as a field of the letter.
import { type ReactNode, useRef } from "react";
import { ask } from "../../../api/client";
import type { Operations } from "../../../api/types";
import { readWholePaper } from "../../../app/files";
import { type Sheet, storedOf } from "../../../app/letters/many";
import { useLists } from "../../../app/lists";
import { isInDoubt, useSave } from "../../../app/saving";
import { usePrintSheets } from "../../../app/sheets/usePrintSheets";
import { type Day, shortDate } from "../../../ui/dates";

/** The words of a letter's layout that stand where its text goes, in the practice's own and in the one that comes with the program. */
const isBody = ({ FieldType, FieldValue = "" }: { FieldType?: string; FieldValue?: string }): boolean =>
  FieldType === "StaticText" && FieldValue.trim().toLowerCase() === "letter text";

const hex = (bytes: ArrayBuffer) =>
  Array.from(new Uint8Array(bytes), (one) => one.toString(16).padStart(2, "0")).join("");

export function useLetter(PatNum: number): {
  isThere: boolean;
  print: (text: string, today: Day) => Promise<void>;
  /** As a letter of the patient, and as a PDF among the images. */
  keep: (text: string, day: Day, DocCategory: number) => Promise<void>;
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

  const layout = () => {
    const own = lists?.SheetDefs.find(
      (one) =>
        one.SheetType === "PatientLetter" &&
        lists.SheetFieldDefs.some((field) => field.SheetDefNum === one.SheetDefNum && isBody(field)),
    );
    return own ? { SheetDefNum: own.SheetDefNum } : { BuiltIn: "PatientLetter" as const };
  };
  const filled = async (text: string): Promise<Sheet> => {
    const { data } = await ask("fillSheet", { Body: { ...layout(), PatNum } });
    const Fields = data.Fields.map((one) => (isBody(one) ? { ...one, FieldValue: text } : one));
    return { ...data, Sheet: { ...data.Sheet, Description: "Visit Summary" }, Fields };
  };

  return {
    isThere: lists !== undefined,
    paper,
    print: async (text, today) => {
      const sheet = await filled(text);
      const of = layout();
      const Body = {
        ...{ Kind: "Sheet", Action: "Printed", Date: today, PatNum },
        ...("SheetDefNum" in of ? of : { Name: "Patient Letter" }),
      } as Operations["logPrinting"]["Body"];
      const noted = await note({ Body });
      if (!noted.ok) throw noted.error;
      await put([sheet]);
    },
    keep: async (text, day, DocCategory) => {
      if (kept.current?.text !== text) {
        const stored = await store({ Body: storedOf(await filled(text)) });
        if (!stored.ok) throw stored.error;
        kept.current = { text, SheetNum: stored.data.SheetNums[0] ?? 0 };
      }
      const file = await readWholePaper({ StoredSheet: kept.current.SheetNum });
      const Sha256 = hex(await crypto.subtle.digest("SHA-256", await file.arrayBuffer()));
      const FileKey = crypto.randomUUID();
      const about = { PatNum, Extension: ".pdf", FileKey, Sha256 };
      const form = new FormData();
      form.append("Document", new Blob([JSON.stringify(about)], { type: "application/json" }));
      form.append("File", file, "visit-summary.pdf");
      const given = await upload({ Body: form });
      if (!given.ok) throw given.error;
      const { FileName } = given.data;
      const made = await create({
        Body: {
          ...{ PatNum, DocCategory, FileName, Sha256: given.data.Sha256, ImgType: "Document" },
          Description: `Visit summary, ${shortDate(day)}`,
        },
      });
      if (made.ok) return;
      // A file that nobody records or takes back would become a document after a day.
      if (!isInDoubt(made.error)) void discard({ Body: { FileKey } });
      throw made.error;
    },
  };
}
