// SPDX-License-Identifier: AGPL-3.0-or-later
// The button Print of a list: the list as it stands on the page, on paper, with its heads again on each sheet. The browser prints it.
import { Fragment, type ReactNode, type RefObject, useEffect, useState } from "react";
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

/** A list on its way to paper. */
export interface ToList {
  /** `handle` of the grid, or the list itself where the page has no grid. */
  grid: RefObject<GridHandle | null> | Shown;
  /** What the audit trail says: `{ Kind: "RecallList" }`. */
  log: Omit<Operations["logPrinting"]["Body"], "Action">;
  title: string;
  /** Below the title: the days, whose rows, and that it isn't all of them. */
  about?: readonly string[];
  /** Below the last row, as a sum. */
  after?: readonly string[];
  /** The long side of the paper lies across. */
  isAcross?: boolean;
}

/**
 * For an entry in a menu: `const { print, paper } = usePrintList()`, with `{paper}` anywhere on the page. The button is `<PrintList … />`.
 *
 * The audit trail says "previewed" before the print window opens: whether paper came out, only the browser knows. Without that entry nothing is
 * printed.
 */
export function usePrintList(): {
  /** Of several each begins on a sheet of its own, and the audit trail has one line, that of the first. */
  print: (what: ToList | readonly ToList[]) => Promise<void>;
  isSaving: boolean;
  paper: ReactNode;
} {
  const [now, setNow] = useState<readonly (ToList & { list: Shown })[] | null>(null);
  const { save, isSaving } = useSave("logPrinting");
  const tell = useTell();
  useEffect(() => {
    if (!now) return;
    const done = () => setNow(null);
    window.addEventListener("afterprint", done);
    window.print();
    return () => window.removeEventListener("afterprint", done);
  }, [now]);
  const print = async (what: ToList | readonly ToList[]) => {
    const all = ("title" in what ? [what] : what).flatMap((one) => {
      const list = "rows" in one.grid ? one.grid : one.grid.current?.shown();
      return list && (list.rows.length > 0 || one.after) ? [{ ...one, list }] : [];
    });
    const [first] = all;
    if (!first) {
      tell({ kind: "info", text: "There is nothing to print." });
      return;
    }
    const noted = await save({ Body: { ...first.log, Action: "Previewed" } });
    if (noted.ok) setNow(all);
    else tell({ kind: "danger", text: `Not printed. ${troubleOf(noted.error).title}` });
  };
  const paper = now?.map(({ list, title, about = [], after = [], isAcross = false }, at) => (
    // biome-ignore lint/suspicious/noArrayIndexKey: they stand as they are until the print window is closed
    <Paper key={at} {...{ list, title, about, after, isAcross }} />
  ));
  return { print, isSaving, paper };
}

/** A list that stands on its page as a table of its own. Of an amount: `{ head: "Price", isRight: true }`. */
export const listOf = (
  heads: readonly (string | { head: string; isRight: boolean })[],
  rows: readonly { key: string | number; cells?: readonly string[]; heading?: string }[],
): Shown => ({
  heads: heads.map((one) =>
    typeof one === "string" ? { id: one, head: one, isRight: false } : { id: one.head, ...one },
  ),
  rows: rows.map(({ key, cells = [], heading }) => ({ key, cells, heading, isSum: false })),
});

/** With `{...missing("…")}` where a right is needed for the list. */
export interface PrintListProps extends Blocked, ToList {
  /** The rows of these choices are here. Otherwise the button waits. */
  isRead: boolean;
  /** Where there is no room for the word. */
  iconOnly?: boolean;
}

export function PrintList({ isRead, iconOnly = false, why, needs, ...what }: PrintListProps) {
  const { print, isSaving, paper } = usePrintList();
  const waits = needs || why || isRead ? why : "The list is still being read.";
  return (
    <>
      <Button
        icon="print"
        iconOnly={iconOnly}
        busy={isSaving}
        onPress={() => void print(what)}
        {...(needs !== undefined && { needs })}
        {...(waits !== undefined && { why: waits })}
      >
        Print
      </Button>
      {paper}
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
  after = [],
  isAcross,
}: Required<Pick<ToList, "title" | "about" | "isAcross">> & Pick<ToList, "after"> & { list: Shown }) {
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
      {after.map((line) => (
        <p key={line} data-after="">
          {line}
        </p>
      ))}
    </div>,
    document.body,
  );
}
