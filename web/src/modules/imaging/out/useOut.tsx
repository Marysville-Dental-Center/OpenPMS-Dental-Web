// SPDX-License-Identifier: AGPL-3.0-or-later
// What takes an image or a mount out of the program: Export, Copy and Print, each as the person sees it here. The line of the log comes first
// each time, and without it nothing leaves. After the Windows app (ControlImageDisplay.cs, ToolBarExport_Click, CopyToClipboard,
// printDocument_PrintPage; ControlImages.cs, ToolBarPrint_Click).
import { useState } from "react";
import { ask as askApi, currentSession } from "../../../api/client";
import type { Operations, Schemas } from "../../../api/types";
import { prefOf, useLists } from "../../../app/lists";
import { useTell } from "../../../app/notice";
import { useSidePanel } from "../../../app/panel";
import { troubleOf } from "../../../app/problems";
import { useRights } from "../../../app/rights";
import { type Saved, useSave } from "../../../app/saving";
import { type Blocked, blockedText } from "../../../ui/Button";
import { useAsk } from "../../../ui/Dialog";
import type { MenuEntry } from "../../../ui/Menu";
import type { ImageRow } from "../answers";
import { give } from "../Download";
import { asShown, type Item, NotReadable, NotTheirs } from "./asShown";
import { PdfPaper } from "./PdfPaper";
import { putOnPaper } from "./paper";
import { countDrawn, dayOfItem, fileOf, hasHeading, headingOf, isTiff, notDrawnWords } from "./words";

/** The item, and what is drawn on it or on its mount. */
export type Shown = Item & { drawings: readonly Schemas["ImageDrawingShown"][] };

type Printed = Omit<Operations["logPrinting"]["Body"], "Action">;
export const printed = (item: Item): Printed =>
  item.is === "mount"
    ? { Kind: "Mount", MountNum: item.mount.Mount.MountNum ?? 0 }
    : { Kind: "Image", DocNum: item.document.DocNum ?? 0 };

const numbersOf = (item: Item) =>
  item.is === "mount" ? { MountNum: item.mount.Mount.MountNum ?? 0 } : { DocNum: item.document.DocNum ?? 0 };
const mountOf = (item: Item) =>
  item.is === "image" ? item.mountNum : item.is === "slot" ? item.mount.Mount.MountNum : undefined;

/** Somebody else has signed in meanwhile, or nobody is any more. It says nothing: who pressed the button isn't there. */
export class Gone extends Error {}
class NoClipboard extends Error {
  override readonly message = "The browser didn't let this page write to the clipboard.";
}

export const wordsOfFault = (error: unknown): string => {
  if (error instanceof NotReadable || error instanceof NotTheirs || error instanceof NoClipboard) return error.message;
  const { title, text } = troubleOf(error);
  return [title, text].filter(Boolean).join(". ").replaceAll("..", ".");
};

/** What stands in the heading of a print: read when it is needed, for the paper alone. */
export function useHeads(patNum: number) {
  const { lists } = useLists("Providers", "Prefs");
  return async () => {
    // The birth date is whole on paper, also for who doesn't see it on the screen. The server enters that in the log.
    const { data: patient } = await askApi("getPatient", { Path: { PatNum: patNum }, Query: { ForPrint: true } });
    const toothNumbers = Number(lists && prefOf(lists.Prefs, "UseInternationalToothNumbers")) || 0;
    return { patient, providers: lists?.Providers ?? [], toothNumbers };
  };
}

/** Runs one thing at a time and says what went wrong. `stillMine` throws when it isn't the same person any more. */
export function useRun() {
  const tell = useTell();
  const [isBusy, setBusy] = useState(false);
  /** `not`: "Not exported." */
  const run = async (not: string, work: (stillMine: () => void) => Promise<void>) => {
    const began = currentSession();
    setBusy(true);
    try {
      await work(() => {
        if (currentSession() !== began) throw new Gone();
      });
    } catch (error) {
      if (!(error instanceof Gone)) tell({ kind: "danger", text: `${not} ${wordsOfFault(error)}` });
    } finally {
      setBusy(false);
    }
  };
  return { run, isBusy };
}
/** Whether the line stands there or not, nothing has left when this throws. */
export async function entered(sending: Promise<Saved<"logAuditLines" | "logPrinting">>): Promise<void> {
  const saved = await sending;
  if (!saved.ok) throw saved.error;
}

export interface Out {
  /** Print, Export and Copy of an image or a mount. */
  entriesOf: (shown: Shown) => MenuEntry[];
  /** Print of a PDF: in the browser's viewer, from which one prints it. */
  printPdf: (docNum: number, title: string) => MenuEntry;
}

export function useOut(patNum: number): Out {
  const tell = useTell();
  const ask = useAsk();
  const { missing } = useRights();
  const openPdf = useOpenPdf();
  const { save: enterLine } = useSave("logAuditLines");
  const { save: enterPrint } = useSave("logPrinting");
  const readHeads = useHeads(patNum);
  const { run, isBusy } = useRun();

  /** Nobody is to take what isn't there for the whole of it. */
  const mayGo = async (shown: Shown, yes: string): Promise<boolean> => {
    const count = drawnOn(shown);
    const title = `${yes} it without what is drawn on it?`;
    return count === 0 || ask({ title, text: notDrawnWords(count), yes });
  };

  const exportIt = async (shown: Shown, isAsTiff: boolean) => {
    if (!(await mayGo(shown, "Export"))) return;
    await run("Not exported.", async (stillMine) => {
      const { name, type } = fileOf(shown, isAsTiff);
      const { sheet, notes } = await asShown(shown, patNum, { isWhole: true });
      const file = await sheet.toFile(type);
      const MountNum = mountOf(shown);
      const line = { Kind: "ImageExported" as const, ...numbersOf(shown), ...(MountNum && { MountNum }) };
      stillMine();
      await entered(enterLine({ Body: { Lines: [line] } }));
      stillMine();
      give(file, name);
      const words =
        "Exported as it shows here. The file is on this computer now: delete it when nobody needs it there.";
      tell({ kind: notes.length > 0 ? "warning" : "done", text: [words, ...notes].join(" ") });
    });
  };

  const copy = (shown: Shown, isWithoutDrawings: boolean) =>
    run("Not copied.", async (stillMine) => {
      const notes: string[] = [];
      const fault: { error?: unknown } = {};
      const make = async () => {
        const made = await asShown(shown, patNum);
        const file = await made.sheet.toFile("image/png");
        notes.push(...made.notes);
        const line = { Kind: "ImageCopied" as const, ...numbersOf(shown) };
        stillMine();
        await entered(
          enterLine({ Body: { Lines: [{ ...line, ...(isWithoutDrawings && { IsWithoutDrawings: true }) }] } }),
        );
        stillMine();
        return file;
      };
      const coming = make().catch((error: unknown) => {
        fault.error = error;
        throw error;
      });
      // The browser lets a page write there only right after somebody has pressed something. So it gets the promise of a picture now.
      await navigator.clipboard.write([new ClipboardItem({ "image/png": coming })]).catch(async () => {
        await coming.catch(() => {});
        throw fault.error ?? new NoClipboard();
      });
      const words = "Copied. It can be pasted into another program.";
      tell({ kind: notes.length > 0 ? "warning" : "done", text: [words, ...notes].join(" ") });
    });

  const print = async (shown: Shown) => {
    if (!(await mayGo(shown, "Print"))) return;
    await run("Not printed.", async (stillMine) => {
      const heads = hasHeading(shown) ? await readHeads() : null;
      const { sheet, notes } = await asShown(shown, patNum, { ground: "#ffffff" });
      const paper = {
        heading: heads ? headingOf(shown, heads) : [],
        picture: await sheet.toFile("image/jpeg"),
        isWide: shown.is === "mount" && isWider(shown.mount.Mount),
      };
      stillMine();
      // The press of Print. What the browser makes of it no page learns, and a paper of our own that somebody looks at first there is none.
      await entered(enterPrint({ Body: { ...printed(shown), Action: "Printed" } }));
      stillMine();
      if (notes.length > 0) tell({ kind: "warning", text: notes.join(" ") });
      await putOnPaper([paper]);
    });
  };

  const entriesOf = (shown: Shown): MenuEntry[] => {
    const waits: Blocked = isBusy ? { why: "One thing at a time." } : {};
    const right = missing("ImageExport", { day: dayOfItem(shown) || undefined });
    const exporting = blockedText(right) ? right : waits;
    const copying: Blocked = canCopy() ? waits : { why: "This browser doesn't let a page copy pictures." };
    const withDrawings: Blocked =
      drawnOn(shown) > 0
        ? { why: 'What is drawn on it doesn\'t show here yet. "Copy without drawings" leaves it out.' }
        : copying;
    return [
      { text: "Print", icon: "print", ...waits, onSelect: () => void print(shown) },
      { text: "Export", ...exporting, onSelect: () => void exportIt(shown, false) },
      ...(shown.is !== "mount" && isTiff(shown.document)
        ? [{ text: "Export TIFF", ...exporting, onSelect: () => void exportIt(shown, true) }]
        : []),
      { text: "Copy", keys: COPY, ...withDrawings, onSelect: () => void copy(shown, false) },
      { text: "Copy without drawings", ...copying, onSelect: () => void copy(shown, true) },
    ];
  };
  const printPdf = (docNum: number, title: string): MenuEntry => ({
    text: "Print",
    icon: "print",
    onSelect: () => openPdf(docNum, title),
  });
  return { entriesOf, printPdf };
}

export function useOpenPdf(): (docNum: number, title: string) => void {
  const { open } = useSidePanel();
  return (docNum, title) =>
    void open(<PdfPaper docNum={docNum} title={title} />, {
      name: `print document ${docNum}`,
      comesBack: true,
      keepsPage: true,
    });
}

export const COPY = "Ctrl+C";

/** The same entries while the item isn't read yet, so that nothing in an open menu moves when it is. */
export const waitingFor = (row: ImageRow): MenuEntry[] =>
  ["Print", "Export", ...(isTiff(row) ? ["Export TIFF"] : []), "Copy", "Copy without drawings"].map((text) => ({
    text,
    why: "It isn't read yet.",
    onSelect: () => {},
    ...(text === "Print" && { icon: "print" as const }),
    ...(text === "Copy" && { keys: COPY }),
  }));

const canCopy = (): boolean => typeof ClipboardItem === "function" && Boolean(navigator.clipboard?.write);

export const drawnOn = (shown: Shown): number =>
  countDrawn(shown.drawings, shown.is === "mount" ? undefined : shown.document.DocNum);

/** ControlImageDisplay.cs, printDocument_PrintPage: with room for the heading, against the paper's own shape. */
const isWider = ({ Width = 0, Height = 0 }: Schemas["Mount"]): boolean => Width / (Height + 55) > 8 / 10.2;
