// SPDX-License-Identifier: AGPL-3.0-or-later
// A PDF in the page: the browser's own viewer, in a frame that shows the file which the page has already, and nothing else. Nothing is loaded
// for it from anywhere. The file is in the memory of the page only, and is let go when the viewer closes.
import { type ReactNode, useEffect, useRef, useState } from "react";
import { type Blocked, Button } from "./Button";
import styles from "./PdfViewer.module.css";
import { Segments } from "./Segments";
import { Failed } from "./States";

type View = "page" | "full";
/** What the viewers of the browsers understand behind the address. Who doesn't know one of these leaves it out. */
const views: Readonly<Record<View, string>> = { page: "toolbar=0&view=Fit", full: "toolbar=0&zoom=100" };

export interface PdfViewerProps {
  /** What it is: "Signed treatment plan". Also for those who hear the page. */
  title: string;
  file: Blob;
  /** Who may print it: without it there is no button. `onPrint` hears of the click; whether paper came out no page learns. */
  print?: (Blocked & { onPrint?: () => void }) | undefined;
  /** Who may keep a copy, and under which name. No name of a patient. */
  save?: (Blocked & { name: string; onSave?: () => void }) | undefined;
  /** More buttons at the right. */
  actions?: ReactNode;
}

/** A PDF begins so, whatever somebody has called the file. */
const begins = "%PDF-";

export function PdfViewer({ title, file, print, save, actions }: PdfViewerProps) {
  const frame = useRef<HTMLIFrameElement>(null);
  const [address, setAddress] = useState<string | null>(null);
  const [isPdf, setPdf] = useState(true);
  const [view, setView] = useState<View>("page");
  useEffect(() => {
    let isHere = true;
    let made: string | undefined;
    void file
      .slice(0, 1024)
      .text()
      .then((text) => {
        if (!isHere) return;
        const is = text.includes(begins);
        setPdf(is);
        // As a PDF and as nothing else: a page that calls itself a document is not run.
        if (is) made = URL.createObjectURL(new Blob([file], { type: "application/pdf" }));
        setAddress(made ?? null);
      });
    return () => {
      isHere = false;
      if (made) URL.revokeObjectURL(made);
    };
  }, [file]);

  if (!isPdf)
    return (
      <Failed title="This file can't be shown here">
        <p>It is no PDF.</p>
      </Failed>
    );
  const { onPrint, ...mayPrint } = print ?? {};
  const { onSave, name = "", ...maySave } = save ?? { name: "" };
  return (
    <section className={styles.viewer} aria-label={title}>
      <div className={styles.head}>
        <Segments
          label="Size"
          value={view}
          segments={[
            { value: "page", text: "FullPage" },
            { value: "full", text: "100%" },
          ]}
          onChange={setView}
        />
        <span className={styles.actions}>
          {actions}
          {save && (
            <Button
              {...maySave}
              onPress={() => {
                if (!address) return;
                const link = document.createElement("a");
                link.href = address;
                link.download = name;
                link.click();
                onSave?.();
              }}
            >
              Save a copy
            </Button>
          )}
          {print && (
            <Button
              icon="print"
              {...mayPrint}
              onPress={() => {
                const shown = frame.current?.contentWindow;
                if (!address || !shown) return;
                shown.focus();
                shown.print();
                onPrint?.();
              }}
            >
              Print
            </Button>
          )}
        </span>
      </div>
      {address && (
        <iframe
          // The viewer reads what stands behind the address only when it begins.
          key={view}
          ref={frame}
          className={styles.frame}
          title={title}
          src={`${address}#${views[view]}`}
        />
      )}
    </section>
  );
}
