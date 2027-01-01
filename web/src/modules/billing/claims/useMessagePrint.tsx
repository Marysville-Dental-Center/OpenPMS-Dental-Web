// SPDX-License-Identifier: AGPL-3.0-or-later
// A message on paper, whole and in letters of one width; only the sign-in of the file's sender isn't there (FormEtransEdit:118).
import { type ReactNode, useCallback, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { ask } from "../../../api/client";
import { pagesOf } from "./message";
import styles from "./messagePaper.module.css";

/**
 * `print` reads the message for the print: the server enters that in the audit trail before it gives the text out, so nothing is entered here, and
 * the text is gone with the print window. False: no text is kept. It throws what the server said.
 */
export function useMessagePrint(): { print: (EtransNum: number) => Promise<boolean>; paper: ReactNode } {
  const [now, setNow] = useState<{ text: string; done: () => void } | null>(null);
  useEffect(() => {
    if (!now) return;
    window.addEventListener("afterprint", now.done, { once: true });
    window.print();
    return () => window.removeEventListener("afterprint", now.done);
  }, [now]);
  const print = useCallback(async (EtransNum: number) => {
    const { data } = await ask("getEtransEdit", { Path: { EtransNum }, Query: { ForPrint: true } });
    const text = data.Etrans.MessageText;
    if (!text) return false;
    await new Promise<void>((done) => setNow({ text, done }));
    setNow(null);
    return true;
  }, []);
  const paper =
    now &&
    createPortal(
      <div className={styles.paper} data-paper="" aria-hidden="true">
        {pagesOf(now.text).map((lines, at) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: the pages stand as they are until the print window is closed
          <pre key={at}>{lines.join("\n")}</pre>
        ))}
      </div>,
      document.body,
    );
  return { print, paper };
}
