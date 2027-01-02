// SPDX-License-Identifier: AGPL-3.0-or-later
// Two people wrote in the same note (ProcNoteMerges in the Windows app). Line ends are one kind here; the API stores them its own way.

const ruler = "-".repeat(54);

export const plain = (note: string): string => note.replace(/\r\n?/g, "\n");
export const isSame = (one: string, other: string): boolean => plain(one) === plain(other);

/** What was added to the note one began from. Where its beginning was changed too: the whole. */
function addedTo(begun: string, mine: string): string {
  const [before, now] = [plain(begun), plain(mine)];
  return before && now.startsWith(before) ? now.slice(before.length).replace(/^\n+/, "") : now;
}

/** Theirs, a line, then what one has added oneself. */
export function mergedNote(theirs: string, begun: string, mine: string): string {
  const added = addedTo(begun, mine);
  if (!added.trim()) return plain(theirs);
  return theirs ? `${plain(theirs)}\n${ruler}\n${added}` : added;
}

/**
 * The note was added to under the draft by one's own work elsewhere, such as the default note of a procedure that was just completed: the draft
 * with that at its end. Null when something else has changed; then the person is asked.
 */
export function withAddition(begun: string, draft: string, stored: string): string | null {
  const [before, now] = [plain(begun).replace(/\n+$/, ""), plain(stored)];
  if (!now.startsWith(before)) return null;
  // A save without an answer was done after all: its words are in the draft already.
  if (plain(draft).startsWith(now)) return plain(draft);
  const added = now.slice(before.length);
  // The last word goes on.
  if (before && added && !added.startsWith("\n")) return null;
  const more = added.replace(/^\n+|\n+$/g, "");
  return [plain(draft).replace(/\n+$/, ""), more].filter(Boolean).join("\n");
}

/** What stands in a note and wasn't in the one it began from: what goes before, the new words, what follows. Whole words only. */
export function newWords(begun: string, note: string): readonly [before: string, added: string, after: string] {
  const [old, now] = [plain(begun).split(/(\s+)/), plain(note).split(/(\s+)/)];
  let start = 0;
  while (start < now.length && now[start] === old[start]) start += 1;
  let end = 0;
  while (end < now.length - start && end < old.length - start && now.at(-1 - end) === old.at(-1 - end)) end += 1;
  const at = now.length - end;
  return [now.slice(0, start).join(""), now.slice(start, at).join(""), now.slice(at).join("")];
}

/** What came into a text after it was sent: behind it, or the new words in it. */
export function cameLater(sent: string, now: string): string {
  const [before, after] = [plain(sent), plain(now)];
  return after.startsWith(before) ? after.slice(before.length) : newWords(before, after)[1];
}
/** The same behind what the note is now, where that is another text than the one that was sent. Null: nothing came. */
export function withLater(sent: string, now: string, stored: string): string | null {
  const later = cameLater(sent, now);
  if (!later.trim()) return null;
  return plain(now).startsWith(plain(sent))
    ? plain(stored) + later
    : `${plain(stored).replace(/\n+$/, "")}\n${later.trim()}`;
}

/** What the save would refuse or what is surely a slip. */
export const faultOf = (note: string): string | null =>
  plain(note).includes("\n".repeat(50))
    ? "The notes contain 50 or more consecutive blank lines. Probably unintentional and must be fixed."
    : null;
