// SPDX-License-Identifier: AGPL-3.0-or-later
// Words that the page puts into a note for somebody, as if they had typed them: Ctrl+Z takes them back.

import type { NoteElement } from "../ui/noteHelp";

const plain = (words: string) => words.replaceAll(/\r\n?/g, "\n");

/** In the place of what stands from there to there; the cursor is behind them afterwards. */
export function insertIn(element: NoteElement, from: number, to: number, given: string): void {
  const words = plain(given);
  const before = element.value;
  element.focus();
  element.setSelectionRange(from, to);
  // Old, but the only way that the browser can undo. All of them have it.
  if (document.execCommand?.("insertText", false, words) && element.value !== before) return;
  // React doesn't hear of a value that is set at the element itself; so it is set as the browser does it.
  const { prototype } = element instanceof HTMLInputElement ? HTMLInputElement : HTMLTextAreaElement;
  const { set } = Object.getOwnPropertyDescriptor(prototype, "value") ?? {};
  set?.call(element, before.slice(0, from) + words + before.slice(to));
  element.dispatchEvent(new Event("input", { bubbles: true }));
  element.setSelectionRange(from + words.length, from + words.length);
}

/** CAPITALS become small letters, these Capitals At Each Word, and everything else capitals. Null without a word. */
export function inOtherCase(text: string): string | null {
  const first = text.split(/\s/).find(Boolean);
  if (!first) return null;
  const small = text.toLowerCase();
  if (first === first.toUpperCase()) return small;
  return first === first.toLowerCase()
    ? small.replaceAll(/(^|[^\p{L}\p{N}'’])(\p{L})/gu, (_, before, letter) => before + letter.toUpperCase())
    : text.toUpperCase();
}
