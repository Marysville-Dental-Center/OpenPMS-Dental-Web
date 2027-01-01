// SPDX-License-Identifier: AGPL-3.0-or-later
// "Dictations (3)" in the header, as in the toolbar of the Windows app: how many of one's own are written out, or couldn't be, and wait to be reviewed.
// Whoever counts them (modules/dictation/over) says so; until then, and where the practice or the server has no dictation, nothing shows.
import { useEffect, useSyncExternalStore } from "react";
import { Button } from "../ui/Button";
import { Icon } from "../ui/Icon";
import type { MenuEntry } from "../ui/Menu";
import styles from "./Dictations.module.css";
import { useOpenPanel } from "./panels";
import { phone, useMedia } from "./useMedia";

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

/** Here all the ways stand beside it, and the words would leave the search no room: a tablet held across, a small desk. */
const tight = "(min-width: 52.0625rem) and (max-width: 85rem)";

/** In the header's row; on a phone there is no room for it. */
export function Dictations() {
  const now = useWaiting();
  const isPhone = useMedia(phone);
  const isTight = useMedia(tight);
  if (!now || isPhone) return null;
  if (!isTight)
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

/** On a phone: in the person's menu. */
export function useDictationsOnPhone(): readonly MenuEntry[] {
  const now = useWaiting();
  const isPhone = useMedia(phone);
  return now && isPhone ? [{ text: now.text, icon: "microphone", onSelect: now.open }] : [];
}
