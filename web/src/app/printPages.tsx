// SPDX-License-Identifier: AGPL-3.0-or-later
// Pages that a module draws itself, each on a sheet of its own: the appointment book, a month of hours. The browser prints them. A list has
// PrintList, a layout of the practice `usePrintSheets`.
import { type ReactNode, useCallback, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import type { Operations } from "../api/types";
import styles from "./printPages.module.css";
import { useSave } from "./saving";

/** What the audit trail says was printed. */
export type PrintLog = Omit<Operations["logPrinting"]["Body"], "Action">;

export interface ToPrint {
  /** Each is a sheet, letter size, with its own margins: nothing is added around it. */
  pages: readonly { key: string; page: ReactNode }[];
  /** The long side of the paper lies at the bottom. */
  isAcross?: boolean;
  /** Written before the print window opens, as only the browser knows whether paper came out. Without that line nothing is printed. */
  log: PrintLog;
}

/**
 * `const { print, paper } = usePrintPages()`, with `{paper}` anywhere on the page. `print` is done when the print window is closed, and throws
 * what the API said when the line for the audit trail couldn't be written.
 */
export function usePrintPages(): { print: (what: ToPrint) => Promise<void>; paper: ReactNode } {
  const { save } = useSave("logPrinting");
  const [now, setNow] = useState<(ToPrint & { done: () => void }) | null>(null);
  useEffect(() => {
    if (!now) return;
    window.addEventListener("afterprint", now.done, { once: true });
    window.print();
    return () => window.removeEventListener("afterprint", now.done);
  }, [now]);
  const print = useCallback(
    async (what: ToPrint) => {
      const noted = await save({ Body: { ...what.log, Action: "Previewed" } });
      if (!noted.ok) throw noted.error;
      await new Promise<void>((done) => setNow({ ...what, done }));
      setNow(null);
    },
    [save],
  );
  const paper =
    now &&
    createPortal(
      <div className={styles.paper} data-paper="" aria-hidden="true">
        {now.pages.map(({ key, page }) => (
          <div key={key} className={now.isAcross ? styles.across : styles.sheet}>
            {page}
          </div>
        ))}
      </div>,
      document.body,
    );
  return { print, paper };
}
