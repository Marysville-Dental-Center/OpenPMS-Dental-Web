// SPDX-License-Identifier: AGPL-3.0-or-later
// Puts filled sheets on paper: fetches their pictures, draws each on a page of its own, and opens the browser's print window.
import { type ReactNode, useCallback, useState } from "react";
import { ask } from "../../api/client";
import { type Filled, undrawn } from "./drawing";
import { SheetPaper } from "./SheetPaper";

/** Why it can't be printed, for a person. */
export class NotPrinted extends Error {}

interface Job {
  sheets: readonly Filled[];
  pictures: ReadonlyMap<string, string>;
  done: () => void;
}

/** `put` is done when the print window is closed. Whether paper came out, only a person knows. `paper` stands somewhere in the page. */
export function usePrintSheets(ClinicNum: number | null = null): {
  put: (sheets: readonly Filled[]) => Promise<void>;
  paper: ReactNode;
} {
  const [job, setJob] = useState<Job | null>(null);
  const put = useCallback(
    async (sheets: readonly Filled[]) => {
      const fields = sheets.flatMap((one) => one.Fields);
      const [first] = undrawn(fields);
      if (first)
        throw new NotPrinted(
          `This layout has a ${first}, which the web app can't print yet. Use the Windows app for it.`,
        );
      const pictures = new Map<string, string>();
      const names = new Set(fields.filter((one) => one.FieldType === "Image").map((one) => one.FieldName ?? ""));
      try {
        for (const Name of names) {
          const Query = { Folder: "SheetImages", Name, ...(ClinicNum && { ClinicNum }) } as const;
          try {
            pictures.set(Name, URL.createObjectURL((await ask("getPracticeFile", { Query })).data));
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
    [ClinicNum],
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
