// SPDX-License-Identifier: AGPL-3.0-or-later
// Printing a prescription, several of them, or what the patient is to read. The API fills the layout; the browser prints it. Only a person
// knows whether paper came out, so they are asked, and then it counts as printed.
import { type ReactNode, useRef, useState } from "react";
import { ask as askApi } from "../../api/client";
import { type Lists, useLists } from "../../app/lists";
import { useTell } from "../../app/notice";
import { useSave } from "../../app/saving";
import { useAsk } from "../../ui/Dialog";
import { shortDate } from "../../ui/dates";
import { Paper } from "./Paper";
import { asksForProcedure, missingIn, type RxPat } from "./rx";
import { builtInPlaces, type Filled, inBatches, type Kind, layoutFor, placesIn, undrawn } from "./sheet";
import { useReadAgain } from "./useReadAgain";
import { wordsFor } from "./words";

interface Job {
  sheets: readonly Filled[];
  pictures: ReadonlyMap<string, string>;
  done: () => void;
}

/** Why it can't be printed, for a person. */
class NotPrinted extends Error {}

export interface Printing {
  /** True when a person said that it is printed. */
  print: (prescriptions: readonly RxPat[]) => Promise<boolean>;
  /** Pat Instr.: what the patient is to read. It changes nothing in the prescription. */
  printInstructions: (prescription: RxPat) => Promise<void>;
  isPrinting: boolean;
  /** Somewhere in the page. */
  paper: ReactNode;
}

/** `ClinicNum`: whose layout, and whose rules about procedures. */
export function usePrinting(PatNum: number, ClinicNum: number | null): Printing {
  const ask = useAsk();
  const tell = useTell();
  const { lists } = useLists("SheetDefs", "Prefs", "ClinicPrefs", "Clinics");
  const { save } = useSave("printRxPats");
  const readAgain = useReadAgain();
  const [job, setJob] = useState<Job | null>(null);
  const [isPrinting, setPrinting] = useState(false);
  const isBusy = useRef(false);

  const putOnPaper = async (
    kind: Kind,
    prescriptions: readonly RxPat[],
    lists: Lists<"SheetDefs" | "Prefs" | "ClinicPrefs">,
  ) => {
    const RxNums = prescriptions.map((one) => one.RxNum ?? 0);
    const layout = layoutFor(kind, lists, ClinicNum);
    let places = kind === "RxMulti" ? builtInPlaces : 1;
    if (kind === "RxMulti" && "SheetDefNum" in layout) {
      const { data } = await askApi("getSheetDefWhole", { Path: layout });
      places = placesIn(data.Fields);
      if (places === 0)
        throw new NotPrinted("MultiRx sheet is invalid. It has no place for a whole prescription: change it in Setup.");
    }
    const sheets: Filled[] = [];
    for (const RxNumsOfOne of inBatches(RxNums, places)) {
      const Body = { ...layout, PatNum, ClinicNum, RxNums: RxNumsOfOne };
      sheets.push((await askApi("fillSheet", { Body })).data);
    }
    const fields = sheets.flatMap((one) => one.Fields);
    const [first] = undrawn(fields);
    if (first)
      throw new NotPrinted(
        `This layout has a ${first}, which the web app can't print yet. Use the Windows app for it.`,
      );
    const pictures = new Map<string, string>();
    try {
      for (const Name of new Set(fields.filter((one) => one.FieldType === "Image").map((one) => one.FieldName ?? ""))) {
        const Query = { Folder: "SheetImages", Name, ...(ClinicNum && { ClinicNum }) } as const;
        try {
          pictures.set(Name, URL.createObjectURL((await askApi("getPracticeFile", { Query })).data));
        } catch {
          // As in the Windows app: a picture that is gone leaves its place empty.
        }
      }
      await new Promise<void>((done) => setJob({ sheets, pictures, done }));
    } finally {
      setJob(null);
      for (const address of pictures.values()) URL.revokeObjectURL(address);
    }
  };

  const run = async (work: () => Promise<boolean>): Promise<boolean> => {
    if (isBusy.current) return false;
    isBusy.current = true;
    setPrinting(true);
    try {
      return await work();
    } catch (error) {
      tell({ kind: "danger", text: `Not printed. ${error instanceof NotPrinted ? error.message : wordsFor(error)}` });
      return false;
    } finally {
      isBusy.current = false;
      setPrinting(false);
    }
  };

  return {
    print: (prescriptions) =>
      run(async () => {
        if (!lists) throw new NotPrinted("The practice's layouts aren't here yet. Try it again in a moment.");
        const ready = prescriptions.filter((one) => one.ProvNum);
        const isAsked = asksForProcedure(lists, ClinicNum);
        const missing = new Set(ready.flatMap((one) => missingIn(one, isAsked)));
        if (ready.length === 0) throw new NotPrinted("At least one prescription with a provider must be selected.");
        if (missing.size > 0)
          throw new NotPrinted(
            ready.length === 1
              ? `Cannot print until missing info is fixed: ${[...missing].join(", ")}.`
              : "One or more of the selected prescriptions is missing information. Please fix and try again.",
          );
        await putOnPaper(ready.length === 1 ? "Rx" : "RxMulti", ready, lists);
        const skipped = prescriptions.filter((one) => !one.ProvNum);
        const isOne = ready.length === 1;
        const isPrinted = await ask({
          title: isOne ? "Did the prescription print?" : `Did all ${ready.length} prescriptions print?`,
          text: (
            <>
              <p>{isOne ? "Only then it counts as printed." : "Only then they count as printed."}</p>
              {skipped.length > 0 && (
                <p>
                  {`Not printed because they do not have a provider: ${skipped
                    .map((one) => [shortDate(one.RxDate), one.Drug].filter(Boolean).join(" "))
                    .join("; ")}.`}
                </p>
              )}
            </>
          ),
          yes: isOne ? "Yes, it is printed" : "Yes, they are printed",
          no: "No",
        });
        if (!isPrinted) return false;
        const saved = await save({ Body: { RxNums: ready.map((one) => one.RxNum ?? 0) } });
        readAgain();
        // The paper is there all the same, so nobody is to print it once more for that.
        if (!saved.ok) tell({ kind: "danger", text: `It isn't marked as printed. ${wordsFor(saved.error)}` });
        return true;
      }),
    printInstructions: async (prescription) => {
      await run(async () => {
        if (!lists) throw new NotPrinted("The practice's layouts aren't here yet. Try it again in a moment.");
        await putOnPaper("RxInstruction", [prescription], lists);
        return true;
      });
    },
    isPrinting,
    paper: job && (
      <Paper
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
