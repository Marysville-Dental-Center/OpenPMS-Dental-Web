// SPDX-License-Identifier: AGPL-3.0-or-later
// The button Print of a list: the list as it stands on the page, on paper, with its heads again on each sheet. The browser prints it.
import { Fragment, type RefObject, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import type { Operations } from "../api/types";
import { type Blocked, Button } from "../ui/Button";
import { type Day, shortDate } from "../ui/dates";
import type { Shown } from "../ui/grid/arrange";
import type { GridHandle } from "../ui/grid/Grid";
import { useTell } from "./notice";
import styles from "./PrintList.module.css";
import { troubleOf } from "./problems";
import { useSave } from "./saving";

/** With `{...missing("…")}` where a right is needed for the list. */
export interface PrintListProps extends Blocked {
  /** `handle` of the grid. */
  grid: RefObject<GridHandle | null>;
  /** What the audit trail says: `{ Kind: "RecallList" }`. */
  log: Omit<Operations["logPrinting"]["Body"], "Action">;
  title: string;
  /** Below the title: the days, whose rows, and that it isn't all of them. */
  about?: readonly string[];
  /** The long side of the paper lies across. */
  isAcross?: boolean;
  /** The rows of these choices are here. Otherwise the button waits. */
  isRead: boolean;
}

/**
 * The audit trail says "previewed" before the print window opens: whether paper came out, only the browser knows. Without that entry nothing is
 * printed.
 */
export function PrintList({ grid, log, title, about = [], isAcross = false, isRead, why, needs }: PrintListProps) {
  const [list, setList] = useState<Shown | null>(null);
  const { save, isSaving } = useSave("logPrinting");
  const tell = useTell();
  useEffect(() => {
    if (!list) return;
    const done = () => setList(null);
    window.addEventListener("afterprint", done);
    window.print();
    return () => window.removeEventListener("afterprint", done);
  }, [list]);
  const print = async () => {
    const shown = grid.current?.shown();
    if (!shown || shown.rows.length === 0) {
      tell({ kind: "info", text: "There is nothing to print." });
      return;
    }
    const noted = await save({ Body: { ...log, Action: "Previewed" } });
    if (noted.ok) setList(shown);
    else tell({ kind: "danger", text: `Not printed. ${troubleOf(noted.error).title}` });
  };
  const waits = needs || why || isRead ? why : "The list is still being read.";
  return (
    <>
      <Button
        icon="print"
        busy={isSaving}
        onPress={() => void print()}
        {...(needs !== undefined && { needs })}
        {...(waits !== undefined && { why: waits })}
      >
        Print
      </Button>
      {list && <Paper list={list} title={title} about={about} isAcross={isAcross} />}
    </>
  );
}

/** "01/04/2027 to 01/08/2027", "Since 01/04/2027" */
export const daysOnPaper = (from: Day | null, to: Day | null): string =>
  from && to
    ? `${shortDate(from)} to ${shortDate(to)}`
    : from
      ? `Since ${shortDate(from)}`
      : to
        ? `Until ${shortDate(to)}`
        : "All dates";

/** The list on paper. It stands beside the page; whoever shows it calls the browser's print window. */
export function Paper({
  list: { heads, rows },
  title,
  about,
  isAcross,
}: Required<Pick<PrintListProps, "title" | "about" | "isAcross">> & { list: Shown }) {
  // Beside the page, so that the page itself can stay away from the paper.
  return createPortal(
    <div className={`${styles.paper} ${isAcross ? styles.across : ""}`} data-paper="">
      <h1>{title}</h1>
      {about.map((line) => (
        <p key={line}>{line}</p>
      ))}
      <table>
        <thead>
          <tr>
            {heads.map(({ id, head, isRight }) => (
              <th key={id} scope="col" data-right={isRight || undefined}>
                {head}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map(({ key, cells, heading, note, isSum }) => (
            <Fragment key={key}>
              <tr data-heading={heading === undefined ? undefined : ""} data-sum={isSum || undefined}>
                {heading !== undefined ? (
                  <td colSpan={heads.length}>{heading}</td>
                ) : (
                  heads.map(({ id, isRight }, at) => (
                    <td key={id} data-right={isRight || undefined}>
                      {cells[at]}
                    </td>
                  ))
                )}
              </tr>
              {note && (
                <tr>
                  <td colSpan={heads.length}>{note}</td>
                </tr>
              )}
            </Fragment>
          ))}
        </tbody>
      </table>
    </div>,
    document.body,
  );
}
