// SPDX-License-Identifier: AGPL-3.0-or-later
// "Print All in Category": its images one after another in one print, each PDF by itself, and what can't be printed by name. After the Windows app
// (ControlImages.cs, ToolBarPrintCategory; ControlImageDisplay.cs, CreatePDF).
import { useEffect, useRef, useState } from "react";
import { ask as askApi } from "../../../api/client";
import type { Schemas } from "../../../api/types";
import { useSidePanel } from "../../../app/panel";
import { useSave } from "../../../app/saving";
import { Bar } from "../../../ui/Bar";
import { type Blocked, Button } from "../../../ui/Button";
import { useAsk } from "../../../ui/Dialog";
import type { MenuEntry } from "../../../ui/Menu";
import { Panel } from "../../../ui/Panel";
import { fileKindOf, type ImageRow, keyOf } from "../answers";
import type { Category } from "../categories";
import { nameOfRow } from "../changes/whole";
import { asShown, inLots, isUnreadable } from "./asShown";
import styles from "./PrintAll.module.css";
import { type PaperSheet, putOnPaper } from "./paper";
import { drawnOn, entered, Gone, printed, type Shown, useHeads, useOpenPdf, useRun } from "./useOut";
import { hasHeading, headingOf } from "./words";

/** More than these no print window takes well. */
const IN_ONE = 50;
const AT_ONCE = 4;
/** On the longer side, in pixels: some 200 to the inch. */
const LONGEST = 2048;

const NONE =
  "No supported files found in category. Supported file types are images and PDFs. Mounts are not supported at this time.";

const kindsOf = (rows: readonly ImageRow[]) => {
  const is = (kind: string) => (row: ImageRow) => row.MountNum === undefined && fileKindOf(row) === kind;
  const images = rows.filter(is("picture"));
  const pdfs = rows.filter(is("pdf"));
  return { images, pdfs, others: rows.filter((row) => !images.includes(row) && !pdfs.includes(row)) };
};

/** For the menu of a category, and for the button beside it. */
export function usePrintAll(patNum: number): (category: Category) => MenuEntry {
  const { open } = useSidePanel();
  return (category) => {
    const { images, pdfs } = kindsOf(category.rows);
    const blocked: Blocked = images.length + pdfs.length > 0 ? {} : { why: NONE };
    return {
      text: "Print All in Category",
      icon: "print",
      ...blocked,
      onSelect: () =>
        void open(<PrintAll patNum={patNum} category={category} />, { name: `print category ${category.number}` }),
    };
  };
}

const counted = (count: number, one: string) => `${count} ${one}${count === 1 ? "" : "s"}`;

function PrintAll({ patNum, category }: { patNum: number; category: Category }) {
  const { close } = useSidePanel();
  const openPdf = useOpenPdf();
  const { images, pdfs, others } = kindsOf(category.rows);
  const lots = Array.from({ length: Math.ceil(images.length / IN_ONE) }, (_, at) => ({
    from: at * IN_ONE,
    rows: images.slice(at * IN_ONE, (at + 1) * IN_ONE),
  }));
  const { print, progress, left } = usePrintLot(patNum);
  return (
    <Panel
      title="Print All in Category"
      about={category.name}
      buttons={<Button onPress={close}>Close</Button>}
      onClose={close}
    >
      {left.length > 0 && (
        <Bar kind="warning">Not on the paper, as they couldn't be read: {left.map(nameOfRow).join("; ")}.</Bar>
      )}
      {images.length > 0 && (
        <section className={styles.part}>
          <h3>{counted(images.length, "image")}, each on a page of its own</h3>
          <ul className={styles.list}>
            {lots.map(({ from, rows }) => (
              <li key={from}>
                <span>{lots.length === 1 ? "All images" : `Images ${from + 1} to ${from + rows.length}`}</span>
                <Button
                  icon="print"
                  why={progress ? "One thing at a time." : undefined}
                  onPress={() => void print(rows)}
                >
                  {lots.length === 1 ? "Print" : `Print ${from + 1} to ${from + rows.length}`}
                </Button>
              </li>
            ))}
          </ul>
          <p role="status" className={styles.quiet}>
            {progress}
          </p>
        </section>
      )}
      {pdfs.length > 0 && (
        <section className={styles.part}>
          <h3>{counted(pdfs.length, "PDF")}, each printed by itself</h3>
          <p className={styles.quiet}>They are stored files, and aren't joined with others.</p>
          <ul className={styles.list}>
            {pdfs.map((row) => (
              <li key={keyOf(row)}>
                <span>{nameOfRow(row)}</span>
                <Button icon="print" onPress={() => openPdf(row.DocNum ?? 0, nameOfRow(row))}>
                  Print
                  <span className="only-read"> {nameOfRow(row)}</span>
                </Button>
              </li>
            ))}
          </ul>
        </section>
      )}
      {others.length > 0 && (
        <section className={styles.part}>
          <h3>Not printed from here</h3>
          <p className={styles.quiet}>Only images and PDFs are. Open a mount to print it.</p>
          <ul className={styles.list}>
            {others.map((row) => (
              <li key={keyOf(row)}>{nameOfRow(row)}</li>
            ))}
          </ul>
        </section>
      )}
    </Panel>
  );
}

/** Reads the images as they are stored now, draws them, enters each in the audit trail, and opens the print window once. */
function usePrintLot(patNum: number) {
  const ask = useAsk();
  const { save } = useSave("logPrinting");
  const readHeads = useHeads(patNum);
  const { run } = useRun();
  const [progress, setProgress] = useState("");
  const [left, setLeft] = useState<readonly ImageRow[]>([]);
  const isHere = useRef(true);
  useEffect(() => {
    isHere.current = true;
    return () => {
      isHere.current = false;
    };
  }, []);

  const print = (rows: readonly ImageRow[]) =>
    run("Not printed.", async (stillMine) => {
      // Who closes the panel wants nothing more.
      const goOn = () => {
        stillMine();
        if (!isHere.current) throw new Gone();
      };
      const unread = new Set<ImageRow>();
      /** One that can't be read doesn't keep the others from the paper. */
      const each = async <From, To>(
        all: readonly From[],
        rowOf: (one: From) => ImageRow,
        does: (one: From) => Promise<To>,
      ) => {
        const made = new Map<From, To>();
        let done = 0;
        await inLots(all, AT_ONCE, async (one) => {
          goOn();
          try {
            made.set(one, await does(one));
          } catch (error) {
            if (!isUnreadable(error)) throw error;
            unread.add(rowOf(one));
          }
          done += 1;
          setProgress(`Reading ${done} of ${all.length}`);
        });
        return all.flatMap((one) => {
          const to = made.get(one);
          return to === undefined ? [] : [to];
        });
      };
      try {
        setLeft([]);
        setProgress(`Reading ${counted(rows.length, "image")}`);
        const read = await each(
          rows,
          (row) => row,
          async (row) => ({ row, shown: shownOf(await viewOf(row)) }),
        );
        goOn();
        const drawn = read.filter(({ shown }) => drawnOn(shown) > 0).map(({ row }) => nameOfRow(row));
        const question = {
          title: "Print without what is drawn on them?",
          text: `What was drawn or found on these doesn't show here yet, so it isn't on the paper either: ${drawn.join("; ")}. The Windows app prints it.`,
          yes: "Print",
        };
        if (drawn.length > 0 && !(await ask(question))) return;
        const heads = read.some(({ shown }) => hasHeading(shown)) ? await readHeads() : null;
        const sheets = await each(
          read,
          ({ row }) => row,
          async ({ shown }): Promise<{ shown: Shown; sheet: PaperSheet }> => {
            const { sheet } = await asShown(shown, patNum, { longest: LONGEST, ground: "#ffffff" });
            const heading = heads && hasHeading(shown) ? headingOf(shown, heads) : [];
            return { shown, sheet: { heading, picture: await sheet.toFile("image/jpeg"), isWide: false } };
          },
        );
        setLeft([...unread]);
        if (sheets.length === 0) return;
        goOn();
        setProgress("Entering it in the audit trail");
        await inLots(sheets, AT_ONCE, ({ shown }) => entered(save({ Body: { ...printed(shown), Action: "Printed" } })));
        goOn();
        await putOnPaper(sheets.map(({ sheet }) => sheet));
      } finally {
        if (isHere.current) setProgress("");
      }
    });
  return { print, progress, left };
}

const viewOf = async ({ DocNum = 0 }: ImageRow) => (await askApi("getDocumentView", { Path: { DocNum } })).data;
const shownOf = ({ Document, Drawings }: Schemas["DocumentView"]): Shown => ({
  is: "image",
  document: Document,
  drawings: Drawings,
});
