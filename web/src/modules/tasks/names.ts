// SPDX-License-Identifier: AGPL-3.0-or-later
// A text names a record by its number, "claim #456". The screen shows the name that came with it, and a save sends the number back
// (StoredTextNames.cs of the Windows app).
import type { Reference } from "./answers";

export interface Named {
  text: string;
  /** In the order of the text: what is shown, and the words that it stands for. */
  spans: readonly { shown: string; words: string }[];
}

const isPartOfWord = (letter: string | undefined) => letter !== undefined && /[\p{L}\p{N}]/u.test(letter);

const isSentenceStart = (before: string) => /(?:^|[.\n])[ \t]*$/.test(before);

/** Where the words stand in the text as a whole: "task #12" isn't in "task #123". */
function places(text: string, words: string): number[] {
  const found: number[] = [];
  const all = text.toLowerCase();
  const sought = words.toLowerCase();
  for (let at = all.indexOf(sought); sought && at >= 0; at = all.indexOf(sought, at + 1))
    if (!isPartOfWord(all[at - 1]) && !isPartOfWord(all[at + sought.length])) found.push(at);
  return found;
}

/** Without a name, or when the person may not know it, the stored words stay. */
export function named(text: string, references: readonly Reference[] = [], { isShort = false } = {}): Named {
  const known = references.flatMap(({ Text, Name, Short, Withheld }) => {
    const shown = (isShort && Short) || Name;
    return shown && !Withheld ? places(text, Text).map((at) => ({ at, length: Text.length, shown })) : [];
  });
  known.sort((one, other) => one.at - other.at || other.length - one.length);
  const spans: { shown: string; words: string }[] = [];
  let result = "";
  let from = 0;
  for (const { at, length, shown } of known) {
    if (at < from) continue;
    result += text.slice(from, at);
    const name = isSentenceStart(text.slice(0, at)) ? shown.charAt(0).toUpperCase() + shown.slice(1) : shown;
    spans.push({ shown: name, words: text.slice(at, at + length) });
    result += name;
    from = at + length;
  }
  return { text: result + text.slice(from), spans };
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
