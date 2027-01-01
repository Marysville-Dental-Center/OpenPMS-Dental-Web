// SPDX-License-Identifier: AGPL-3.0-or-later
// "Dictations (3)" in the header, as in the toolbar of the Windows app: how many of one's own are written out, or couldn't be, and wait to be reviewed.
// Whoever counts them (modules/dictation/over) says so; until then, and where the practice or the server has no dictation, nothing shows.
import { useEffect, useSyncExternalStore } from "react";
import { Button } from "../ui/Button";
import { Icon } from "../ui/Icon";
import type { MenuEntry } from "../ui/Menu";
import styles from "./Dictations.module.css";
import { useOpenPanel } from "./panels";
import { room, useRoom } from "./room";

let waiting: number | null = null;
const listeners = new Set<() => void>();
const say = (count: number | null) => {
  waiting = count;
  for (const listener of listeners) listener();
};
/** 0: dictation is there, and none waits. When the one who says it is gone, nobody knows. */
export function useSaysWaiting(count: number): void {
  useEffect(() => say(count), [count]);
  useEffect(() => () => say(null), []);
}

function useWaiting(): { shown: string; text: string; open: () => void } | null {
  const openPanel = useOpenPanel();
  const count = useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => waiting,
  );
  if (count === null) return null;
  const shown = count > 99 ? "99+" : count > 0 ? String(count) : "";
  return {
    shown,
    text: shown ? `Dictations (${shown})` : "Dictations",
    // What is typed on the page stays: one may have come for the words of its note.
    open: () => void openPanel("dictation", {}, { keepsPage: true }),
  };
}

/** In the header's row: in words, as a picture with the number, or not at all, as there is room. */
export function Dictations() {
  const now = useWaiting();
  const space = useRoom();
  if (!now || space === room.least) return null;
  if (space === room.whole)
    return (
      <Button kind="onHeader" onPress={now.open}>
        {now.text}
      </Button>
    );
  return (
    <button type="button" className={styles.short} aria-label={now.text} title={now.text} onClick={now.open}>
      <Icon name="microphone" />
      {now.shown && <span className={styles.count}>{now.shown}</span>}
    </button>
  );
}

/** Without room for it in the header: in the person's menu. */
export function useDictationsInMenu(): readonly MenuEntry[] {
  const now = useWaiting();
  const space = useRoom();
  return now && space === room.least ? [{ text: now.text, icon: "microphone", onSelect: now.open }] : [];
}
