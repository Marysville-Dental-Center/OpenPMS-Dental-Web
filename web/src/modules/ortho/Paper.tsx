// SPDX-License-Identifier: AGPL-3.0-or-later
// The tab on paper: the chart's name, the tab, the patient, the day, and its rows as they stand. It is there only while the browser prints.
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { useTell } from "../../app/notice";
import { troubleOf } from "../../app/problems";
import { useSave } from "../../app/saving";
import { type Day, shortDate } from "../../ui/dates";
import type { Lists } from "./lists";
import styles from "./Paper.module.css";
import { whenShown } from "./VisitTable";
import { type Changes, isChanged, signedWords, type Tab, textIn, type Visit } from "./visits";

export interface OnPaper {
  title: string;
  tab: Tab;
  name: string;
  today: Day;
  visits: readonly Visit[];
  changes: Changes;
  lists: Lists;
}

/** Prints by the browser. The audit trail says that somebody had the print window open: whether paper came out, only the browser knows. */
export function usePrinting(PatNum: number, paper: OnPaper) {
  const [isPrinting, setPrinting] = useState(false);
  const { save } = useSave("logPrinting");
  const tell = useTell();
  useEffect(() => {
    if (!isPrinting) return;
    const done = () => setPrinting(false);
    window.addEventListener("afterprint", done);
    window.print();
    return () => window.removeEventListener("afterprint", done);
  }, [isPrinting]);
  const print = async () => {
    const noted = await save({ Body: { Kind: "OrthoChart", PatNum, Action: "Previewed" } });
    if (noted.ok) setPrinting(true);
    else tell({ kind: "danger", text: `Not printed. ${troubleOf(noted.error).title}` });
  };
  return { print: () => void print(), paper: isPrinting && <Paper {...paper} /> };
}

function Paper({ title, tab, name, today, visits, changes, lists }: OnPaper) {
  return createPortal(
    <div className={styles.paper} data-paper="">
      <h1>{title}</h1>
      <p>{[tab.name !== title && tab.name, name, shortDate(today)].filter(Boolean).join(" · ")}</p>
      <table>
        <thead>
          <tr>
            <th scope="col">Date</th>
            {tab.columns.map((column) => (
              <th key={column.name} scope="col">
                {column.head}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {visits.map((visit) => {
            const change = changes.get(visit.key);
            const isUnsaved = isChanged(visit, change);
            return (
              <tr key={visit.key}>
                <td>{whenShown(visit)}</td>
                {tab.columns.map(({ name, kind }) => (
                  <td key={name}>
                    {kind === "provider"
                      ? lists.provider(visit.ProvNum)?.Abbr
                      : kind === "signature"
                        ? isUnsaved
                          ? "Unsaved"
                          : signedWords(visit)
                        : textIn(visit, change, name)}
                  </td>
                ))}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>,
    document.body,
  );
}
