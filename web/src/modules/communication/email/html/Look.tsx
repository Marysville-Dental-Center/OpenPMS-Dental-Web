// SPDX-License-Identifier: AGPL-3.0-or-later
// What the markup of a formatted e-mail becomes, half a second after the last letter.
import { useEffect, useState } from "react";
import { MarkupFault, toHtml } from "../../../../app/markup/translate";
import styles from "../email.module.css";
import { Formatted } from "../formatted/Formatted";
import type { Folder } from "./folder";

function lookOf(text: string, isRaw: boolean, master: string | null): { html: string; fault: string | null } {
  try {
    return { html: isRaw ? text : toHtml(text, master), fault: null };
  } catch (error) {
    if (error instanceof MarkupFault) return { html: "", fault: error.message };
    throw error;
  }
}

export function Look({
  text,
  isRaw,
  master,
  folder,
}: {
  text: string;
  isRaw: boolean;
  master: string | null;
  folder: Folder;
}) {
  const [look, setLook] = useState(() => lookOf(text, isRaw, master));
  // What is half written has no look of its own: the one before stays, and why stands beside it.
  useEffect(() => {
    const wait = setTimeout(
      () =>
        setLook((before) => {
          const next = lookOf(text, isRaw, master);
          return next.fault ? { html: before.html, fault: next.fault } : next;
        }),
      500,
    );
    return () => clearTimeout(wait);
  }, [text, isRaw, master]);
  return (
    <div className={styles.part}>
      <span className={styles.label}>Preview</span>
      {look.fault && <p className={styles.quiet}>{`Not yet as it stands above. ${look.fault}`}</p>}
      <Formatted html={look.html} own={folder.read} title="Preview" />
    </div>
  );
}
