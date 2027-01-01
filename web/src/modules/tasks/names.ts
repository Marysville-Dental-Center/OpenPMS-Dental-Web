// SPDX-License-Identifier: AGPL-3.0-or-later
// A text names a record by its number, "claim #456". The screen shows the name that came with it, and a save sends the number back
// (StoredTextNames.cs of the Windows app).
import { partsOf, type Reference, textOf } from "../../app/recordNames";

export interface Named {
  text: string;
  /** In the order of the text: what is shown, and the words that it stands for. */
  spans: readonly { shown: string; words: string }[];
}

/** Without a name, or when the person may not know it, the stored words stay. */
export function named(text: string, references: readonly Reference[] = [], { isShort = false } = {}): Named {
  const parts = partsOf(text, references, { isShort });
  return {
    text: textOf(parts),
    spans: parts.flatMap(({ text: shown, words }) => (words === undefined ? [] : [{ shown, words }])),
  };
}

/** What was typed stays as typed; each name that still stands there becomes its words again. */
export function stored(text: string, spans: Named["spans"]): string {
  let result = "";
  let from = 0;
  for (const { shown, words } of spans) {
    const at = text.indexOf(shown, from);
    if (at < 0) continue;
    result += text.slice(from, at) + words;
    from = at + shown.length;
  }
  return result + text.slice(from);
}
