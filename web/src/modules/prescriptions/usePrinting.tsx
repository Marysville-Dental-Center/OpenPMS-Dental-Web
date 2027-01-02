// SPDX-License-Identifier: AGPL-3.0-or-later
// Printing a prescription, several of them, or what the patient is to read. The API fills the layout; the browser prints it. Only a person
// knows whether paper came out, so they are asked, and then it counts as printed.
import { type ReactNode, useRef, useState } from "react";
import { ask as askApi } from "../../api/client";
import { type Lists, useLists } from "../../app/lists";
import { useTell } from "../../app/notice";
import { isCancelled, useSaveAsking } from "../../app/questions";
import { useSave } from "../../app/saving";
import type { Filled } from "../../app/sheets/drawing";
import { NotPrinted, usePrintSheets } from "../../app/sheets/usePrintSheets";
import { useAsk } from "../../ui/Dialog";
import { shortDate } from "../../ui/dates";
import { inOurPlaces } from "./places";
import { asksForProcedure, missingIn, type RxPat } from "./rx";
import { builtInPlaces, inBatches, isTorn, type Kind, type Layout, layoutFor, placesIn } from "./sheet";
import { type Checking, NotRead } from "./useAllergies";
import { useReadAgain } from "./useReadAgain";
import { wordsFor } from "./words";

const drugOf = ({ Drug = "", RxCui }: RxPat) => ({ name: Drug, RxCui });

export interface Printing {
  /** True when a person said that it is printed. */
  print: (prescriptions: readonly RxPat[]) => Promise<boolean>;
  /** Pat Instr.: what the patient is to read. It changes nothing in the prescription. */
  printInstructions: (prescription: RxPat) => Promise<void>;
  isPrinting: boolean;
  /** Somewhere in the page. */
  paper: ReactNode;
}

/** `ClinicNum`: whose layout, and whose rules about procedures. `checking`: whether a person goes on, where the patient is allergic to one of them. */
export function usePrinting(
  PatNum: number,
  ClinicNum: number | null,
  { mayPrint, isAskedThere }: Pick<Checking, "mayPrint" | "isAskedThere">,
): Printing {
  const ask = useAsk();
  const tell = useTell();
  const { lists } = useLists("SheetDefs", "Prefs", "ClinicPrefs", "Clinics");
  const { save } = useSave("printRxPats");
  const saveAsking = useSaveAsking();
  const readAgain = useReadAgain();
  const { put, paper } = usePrintSheets(ClinicNum);
  const [isPrinting, setPrinting] = useState(false);
  const isBusy = useRef(false);

  /** Whether some of several got a paper of their own. */
  const putOnPaper = async (
    kind: Kind,
    prescriptions: readonly RxPat[],
    lists: Lists<"SheetDefs" | "Prefs" | "ClinicPrefs">,
  ): Promise<boolean> => {
    const RxNums = prescriptions.map((one) => one.RxNum ?? 0);
    const layout = layoutFor(kind, lists, ClinicNum);
    let places = kind === "RxMulti" ? builtInPlaces : 1;
    if (kind === "RxMulti" && "SheetDefNum" in layout) {
      const { data } = await askApi("getSheetDefWhole", { Path: layout });
      places = placesIn(data.Fields);
      if (places === 0)
        throw new NotPrinted("MultiRx sheet is invalid. It has no place for a whole prescription: change it in Setup.");
    }
    const filled = async (layout: Layout, RxNums: number[]) => {
      const { data } = await askApi("fillSheet", { Body: { ...layout, PatNum, ClinicNum, RxNums } });
      return "BuiltIn" in layout ? await inOurPlaces(data, layout.BuiltIn) : data;
    };
    const sheets: Filled[] = [];
    let isApart = false;
    for (const batch of inBatches(RxNums, places)) {
      const sheet = await filled(layout, batch);
      if (kind !== "RxMulti" || !isTorn(sheet)) {
        sheets.push(sheet);
        continue;
      }
      // Each on a paper of its own, so that none has its signature on another paper than its drug.
      const text = "Their texts are too long for one sheet. Each can come on a paper of its own.";
      isApart ||= await ask({ title: "Print them one by one?", text, yes: "Print one by one", no: "Cancel" });
      if (!isApart) throw new NotPrinted("It was cancelled.");
      for (const RxNum of batch) sheets.push(await filled(layoutFor("Rx", lists, ClinicNum), [RxNum]));
    }
    await put(sheets);
    return isApart;
  };

  /**
   * The server's own question, before anything goes to the printer. What was asked here isn't asked again, and its answer is kept there. It takes each
   * number for every prescription that it comes with, so those with other allergies go by themselves: what was read of one drug wasn't of another.
   */
  const mayPrintThere = async (ready: readonly RxPat[], seen: readonly (readonly number[])[]): Promise<boolean> => {
    if (!(await isAskedThere())) return true;
    const groups = new Map<string, { RxNums: number[]; AllergiesSeen: number[] }>();
    ready.forEach((one, at) => {
      const AllergiesSeen = [...new Set(seen[at])].toSorted((a, b) => a - b);
      const key = AllergiesSeen.join();
      const RxNums = [...(groups.get(key)?.RxNums ?? []), one.RxNum ?? 0];
      groups.set(key, { RxNums, AllergiesSeen });
    });
    for (const group of groups.values()) {
      const { saved } = await saveAsking<"printRxPats">((Answers) =>
        save({ Body: { ...group, CheckOnly: true, Answers } }),
      );
      if (saved.ok) continue;
      if (isCancelled(saved.error)) return false;
      throw saved.error;
    }
    return true;
  };
  /** Here and there, all of them or none. */
  const mayGoOnPaper = async (ready: readonly RxPat[]): Promise<boolean> => {
    const seen = await mayPrint(ready.map(drugOf));
    return seen !== null && (await mayPrintThere(ready, seen));
  };

  const run = async (work: () => Promise<boolean>): Promise<boolean> => {
    if (isBusy.current) return false;
    isBusy.current = true;
    setPrinting(true);
    try {
      return await work();
    } catch (error) {
      tell({
        kind: "danger",
        text: `Not printed. ${error instanceof NotPrinted || error instanceof NotRead ? error.message : wordsFor(error)}`,
      });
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
        if (!(await mayGoOnPaper(ready))) return false;
        const isApart = await putOnPaper(ready.length === 1 ? "Rx" : "RxMulti", ready, lists);
        const skipped = prescriptions.filter((one) => !one.ProvNum);
        const isOne = ready.length === 1;
        const isPrinted = await ask({
          title: isOne ? "Did the prescription print?" : `Did all ${ready.length} prescriptions print?`,
          text: (
            <>
              <p>{isOne ? "Only then it counts as printed." : "Only then they count as printed."}</p>
              {isApart && <p>Each came on a paper of its own.</p>}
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
        if (!(await mayGoOnPaper([prescription]))) return false;
        await putOnPaper("RxInstruction", [prescription], lists);
        return true;
      });
    },
    isPrinting,
    paper,
  };
}
