// SPDX-License-Identifier: AGPL-3.0-or-later
// What Copy has put on the clipboard, for Paste in this program: then it is a copy of the item with its details, and no new photo. After
// ControlImageDisplay.cs (CopyToClipboard). The Windows app puts the item's number on the clipboard beside the picture. A browser shows a page
// no such thing in what was pasted with Ctrl+V, so this page remembers the picture. Only in its memory, and only for who copied it.
import { currentSession } from "../../../api/client";
import { isSamePicture } from "./canvas";

export type Copied = ({ docNum: number } | { mountNum: number }) & { patNum: number; isWithoutDrawings: boolean };

let last: { item: Copied; file: Blob; session: ReturnType<typeof currentSession> } | null = null;

export function rememberCopied(item: Copied, file: Blob): void {
  last = { item, file, session: currentSession() };
}

/** The item whose picture this is. Null: it came from elsewhere, or was changed there, or another person has signed in since. */
export async function copiedItem(picture: Blob): Promise<Copied | null> {
  const copied = last;
  if (copied?.session !== currentSession()) last = null;
  if (!copied || !last) return null;
  return (await isSamePicture(copied.file, picture).catch(() => false)) ? copied.item : null;
}
