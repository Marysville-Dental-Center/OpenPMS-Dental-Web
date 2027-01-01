// SPDX-License-Identifier: AGPL-3.0-or-later
// Where in a markup one is: MarkupCheck.IsInMark of the Windows app, read once from the start, as only the start says which marks are open.

/** What follows a "<" that begins a mark. Before anything else, as in "3 < 4" or "<3", it is text. */
export const beginsMark = "[A-Za-z/!?]";
const begins = new RegExp(beginsMark);
const isOfName = /[\w:-]/;

/** The mark that what comes behind a text stands in. `quote`: of the value that it stands in, "" for none; `attribute`: that value's name. */
export interface Within {
  attribute: string;
  quote: string;
}

/** The name before the "=" that ends the text. */
function nameAtEnd(text: string): string {
  const given = text.trimEnd();
  if (!given.endsWith("=")) return "";
  const before = given.slice(0, -1).trimEnd();
  let from = before.length;
  while (from > 0 && isOfName.test(before[from - 1] ?? "")) from -= 1;
  return before.slice(from);
}

/** Null: it stands in no mark. Between quotation marks nothing counts but the one that closes them. */
export function markAround(before: string): Within | null {
  let mark = -1;
  let quote = -1;
  for (let at = 0; at < before.length; at++) {
    const sign = before[at];
    const next = before[at + 1];
    if (quote >= 0) {
      if (sign === before[quote]) quote = -1;
    } else if (sign === "&" && (next === "<" || next === ">")) at += 1;
    else if (sign === "<" && (next === undefined || begins.test(next))) mark = at;
    else if (mark >= 0 && sign === ">") mark = -1;
    else if (mark >= 0 && (sign === '"' || sign === "'")) quote = at;
  }
  if (mark < 0) return null;
  return quote < 0
    ? { attribute: "", quote: "" }
    : { attribute: nameAtEnd(before.slice(mark, quote)), quote: before[quote] ?? "" };
}
