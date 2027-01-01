// SPDX-License-Identifier: AGPL-3.0-or-later
// A list on paper: what was searched for, and all of its rows.
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import type { Operations } from "../../api/types";
import { useSave } from "../../app/saving";
import { useSaid } from "./asking";
import styles from "./Paper.module.css";

interface Printed {
  title: string;
  /** The lines below the title: what was searched for. */
  about: readonly string[];
  heads: readonly string[];
  rows: readonly (readonly string[])[];
}

/** The audit trail says that somebody had the print window open; whether paper came out, only the browser knows. */
export function usePaper(log: Operations["logPrinting"]["Body"], { title, about, heads, rows }: Printed) {
  const [isPrinting, setPrinting] = useState(false);
  const { save } = useSave("logPrinting");
  const said = useSaid();
  useEffect(() => {
    if (!isPrinting) return;
    const done = () => setPrinting(false);
    window.addEventListener("afterprint", done);
    window.print();
    return () => window.removeEventListener("afterprint", done);
  }, [isPrinting]);
  const paper =
    isPrinting &&
    createPortal(
      <div data-paper className={styles.paper}>
        <h1>{title}</h1>
        {about.map((line) => (
          <p key={line}>{line}</p>
        ))}
        <table>
          <thead>
            <tr>
              {heads.map((head) => (
                <th key={head}>{head}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((cells, at) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: a row of the paper is its place
              <tr key={at}>
                {cells.map((cell, place) => (
                  // biome-ignore lint/suspicious/noArrayIndexKey: a cell is its column
                  <td key={place}>{cell}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>,
      document.body,
    );
  return { print: async () => setPrinting(said(await save({ Body: log }))), paper };
}
