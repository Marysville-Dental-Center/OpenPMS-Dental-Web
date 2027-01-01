// SPDX-License-Identifier: AGPL-3.0-or-later
// Puts filled sheets on paper: fetches their pictures, draws each on a page of its own, and opens the browser's print window.
import { type ReactNode, useCallback, useState } from "react";
import { ask as read } from "../../api/client";
import { useAsk } from "../../ui/Dialog";
import { type Filled, longerThanPlace, undrawn } from "./drawing";
import { SheetPaper } from "./SheetPaper";

/** Why it can't be printed, for a person. */
export class NotPrinted extends Error {}

const few = 3;
/** The beginning of each, so that one finds it on the paper. */
function named(texts: readonly string[]): string {
  const shown = texts.slice(0, few).map((text) => {
    const words = text.trim().replace(/\s+/g, " ");
    return `“${words.length > 50 ? `${words.slice(0, 50)}…` : words}”`;
  });
  return texts.length > few ? `${shown.join(", ")} and ${texts.length - few} more` : shown.join(", ");
}

interface Job {
  sheets: readonly Filled[];
  pictures: ReadonlyMap<string, string>;
  done: () => void;
}

/** What becomes of such a text on the web server's paper (docs/web-server.md, "Papers"). */
const inPdf = (sheets: readonly Filled[]): string =>
  sheets.some(({ Sheet }) => Sheet.SheetType?.startsWith("Label") || Sheet.SheetType === "DepositSlip")
    ? "A PDF of the same sheet, and the copy that is filed, ends there."
    : "In a PDF of the same sheet the place grows, and what is below moves down. A copy that the Windows app has made ends there.";

/** `put` is done when the print window is closed. Whether paper came out, only a person knows. `paper` stands somewhere in the page. */
export function usePrintSheets(ClinicNum: number | null = null): {
  put: (sheets: readonly Filled[]) => Promise<void>;
  paper: ReactNode;
} {
  const [job, setJob] = useState<Job | null>(null);
  const confirm = useAsk();
  const put = useCallback(
    async (sheets: readonly Filled[]) => {
      const fields = sheets.flatMap((one) => one.Fields);
      const [first] = undrawn(fields);
      if (first)
        throw new NotPrinted(
          `This layout has a ${first}, which the web app can't print yet. Use the Windows app for it.`,
        );
      // Two papers of the same thing mustn't say different things without a word.
      const long = longerThanPlace(sheets);
      const isOne = long.length === 1;
      const text = `${isOne ? "This text is longer than its place" : "These texts are longer than their places"}: ${named(long)}. This print has all of ${isOne ? "it" : "them"}, also below the place. ${inPdf(sheets)}`;
      if (long.length > 0 && !(await confirm({ title: "Print all the same?", text, yes: "Print", no: "Cancel" })))
        throw new NotPrinted("It was cancelled.");
      const pictures = new Map<string, string>();
      const names = new Set(fields.filter((one) => one.FieldType === "Image").map((one) => one.FieldName ?? ""));
      try {
        for (const Name of names) {
          const Query = { Folder: "SheetImages", Name, ...(ClinicNum && { ClinicNum }) } as const;
          try {
            pictures.set(Name, URL.createObjectURL((await read("getPracticeFile", { Query })).data));
          } catch {
            // As in the Windows app: a picture that is gone leaves its place empty.
          }
        }
        await new Promise<void>((done) => setJob({ sheets, pictures, done }));
      } finally {
        setJob(null);
        for (const address of pictures.values()) URL.revokeObjectURL(address);
      }
    },
    [ClinicNum, confirm],
  );
  return {
    put,
    paper: job && (
      <SheetPaper
        sheets={job.sheets}
        pictures={job.pictures}
        onReady={() => {
          window.addEventListener("afterprint", job.done, { once: true });
          window.print();
        }}
      />
    ),
  };
}
