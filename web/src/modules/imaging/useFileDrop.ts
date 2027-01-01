// SPDX-License-Identifier: AGPL-3.0-or-later
// Files that are dragged into the window: onto a category of the list, or onto the mount that is open. After ImageSelector.xaml.cs (Drop) and
// ControlImageDisplay.cs (panelMain_DragDrop).
import { useEffect, useRef, useState } from "react";
import type { Given } from "./incoming";
import { type Target, targetAt } from "./useDragging";

/** A category of the list, or `null` for the list below them; or a place in the mount. */
export type FileGoal = { category: number | null } | { slot: Target };

function goalAt(event: DragEvent): FileGoal | undefined {
  const slot = targetAt({ x: event.clientX, y: event.clientY });
  if (slot !== undefined) return { slot };
  const on = event.target instanceof Element ? event.target : null;
  const line = on?.closest<HTMLElement>("[data-category]");
  if (line) return { category: Number(line.dataset.category) };
  return on?.closest("[data-takes-files]") ? { category: null } : undefined;
}

const hasFiles = (event: DragEvent) => event.dataTransfer?.types.includes("Files") ?? false;

/** A folder comes as a file that can't be read, and only its entry says what it is. */
export function givenIn({ items, files }: DataTransfer): Given[] {
  const found = [...(items ?? [])].flatMap((one): Given[] => {
    const file = one.kind === "file" ? one.getAsFile() : null;
    return file ? [{ file, isFolder: one.webkitGetAsEntry?.()?.isDirectory ?? false }] : [];
  });
  return found.length > 0 ? found : [...files].map((file) => ({ file }));
}

/** Where they are now. Files that are dropped elsewhere on the page do nothing: the browser would leave the page and show them. */
export function useFileDrop(takes: (goal: FileGoal) => boolean, onDrop: (given: Given[], goal: FileGoal) => void) {
  const [over, setOver] = useState<FileGoal | null>(null);
  const latest = useRef({ takes, onDrop });
  latest.current = { takes, onDrop };
  useEffect(() => {
    const heard = new AbortController();
    const show = (goal: FileGoal | null) =>
      setOver((before) => (JSON.stringify(before) === JSON.stringify(goal) ? before : goal));
    const find = (event: DragEvent) => {
      const goal = goalAt(event);
      return goal && latest.current.takes(goal) ? goal : null;
    };
    const along = (event: DragEvent) => {
      if (!hasFiles(event) || event.defaultPrevented) return;
      event.preventDefault();
      const goal = find(event);
      if (event.dataTransfer) event.dataTransfer.dropEffect = goal ? "copy" : "none";
      show(goal);
    };
    const drop = (event: DragEvent) => {
      show(null);
      if (!hasFiles(event) || event.defaultPrevented || !event.dataTransfer) return;
      event.preventDefault();
      const goal = find(event);
      if (goal) latest.current.onDrop(givenIn(event.dataTransfer), goal);
    };
    window.addEventListener("dragover", along, { signal: heard.signal });
    window.addEventListener("drop", drop, { signal: heard.signal });
    // Out of the window.
    window.addEventListener("dragleave", (event) => event.relatedTarget === null && show(null), {
      signal: heard.signal,
    });
    return () => heard.abort();
  }, []);
  return over;
}
