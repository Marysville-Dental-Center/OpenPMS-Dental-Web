// SPDX-License-Identifier: AGPL-3.0-or-later
// A picture or files from the clipboard: by Ctrl+V, or by the button. After ControlImageDisplay.cs (ToolBarPaste_Click).
import { useEffect, useRef } from "react";
import type { Given } from "./incoming";
import { givenIn } from "./useFileDrop";

/** What came. `isPicture`: a picture by itself, such as a part of the screen, and no file. */
export interface Pasted {
  given: readonly Given[];
  isPicture: boolean;
}

const pictureOf = (picture: Blob, ending: string): Pasted => ({
  given: [{ file: new File([picture], `Pasted picture.${ending}`, { type: picture.type }) }],
  isPicture: true,
});

/** So the browsers name a picture that is no file. */
const isNoFile = ({ name }: File) => name === "image.png";

/** By the browser's own event and not by the key, as only that brings files too, and asks nobody for leave. */
export function usePasteKey(onPaste: (pasted: Pasted) => void): void {
  const latest = useRef(onPaste);
  latest.current = onPaste;
  useEffect(() => {
    const hear = (event: ClipboardEvent) => {
      const on = event.target instanceof Element ? event.target : null;
      // Who writes, or answers a question, means that.
      if (
        event.defaultPrevented ||
        on?.closest("input, textarea, [contenteditable], [data-panel], dialog, [role=dialog]")
      )
        return;
      const given = event.clipboardData ? givenIn(event.clipboardData) : [];
      const [first] = given;
      event.preventDefault();
      latest.current(
        given.length === 1 && first && isNoFile(first.file)
          ? pictureOf(first.file, "png")
          : { given, isPicture: false },
      );
    };
    document.addEventListener("paste", hear);
    return () => document.removeEventListener("paste", hear);
  }, []);
}

/** For the button. The browser asks for leave the first time, and shows a page no files that were copied. Null: no picture is there. */
export async function readPasted(): Promise<Pasted | null> {
  for (const item of await navigator.clipboard.read()) {
    const type = item.types.find((one) => one === "image/png") ?? item.types.find((one) => one === "image/jpeg");
    if (type) return pictureOf(await item.getType(type), type === "image/png" ? "png" : "jpg");
  }
  return null;
}
