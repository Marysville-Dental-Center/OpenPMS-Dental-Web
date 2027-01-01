// SPDX-License-Identifier: AGPL-3.0-or-later
// Ctrl+C copies the chosen image. By the browser's own event and not by the key, so that a text that somebody has marked is copied as ever.
import { useEffect, useRef } from "react";
import { useTell } from "../../../app/notice";
import { blockedText } from "../../../ui/Button";
import type { MenuEntries, MenuEntry } from "../../../ui/Menu";
import { COPY } from "./useOut";

/** Those that are on the page. The one that came last is asked first: a slot of the mount before the mount itself. */
const parts: { current: MenuEntry | undefined }[] = [];

function onCopy(event: ClipboardEvent) {
  const on = document.activeElement;
  const isText =
    on?.closest("input, textarea, [contenteditable], [data-panel]") || getSelection()?.isCollapsed === false;
  const entry = parts.findLast((one) => one.current)?.current;
  if (event.defaultPrevented || isText || !entry) return;
  event.preventDefault();
  entry.onSelect();
}

export function useCopyKey(entries: MenuEntries): void {
  const tell = useTell();
  const found = entries.find((one): one is MenuEntry => typeof one === "object" && "keys" in one && one.keys === COPY);
  const why = found && blockedText(found);
  const entry = useRef<MenuEntry | undefined>(undefined);
  entry.current = found && (why ? { ...found, onSelect: () => tell({ kind: "warning", text: why }) } : found);
  useEffect(() => {
    if (parts.length === 0) document.addEventListener("copy", onCopy);
    parts.push(entry);
    return () => {
      parts.splice(parts.indexOf(entry), 1);
      if (parts.length === 0) document.removeEventListener("copy", onCopy);
    };
  }, []);
}
