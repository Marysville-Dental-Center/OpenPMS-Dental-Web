// SPDX-License-Identifier: AGPL-3.0-or-later
// The sentences of a text, as TextSentences.cs of the Windows app has them: one ends at a line's end, or at ".", "!" or "?" before white space and a word
// that isn't in small letters. "Dr.", "a.m." and an initial end none.
export interface Span {
  start: number;
  length: number;
}

const abbreviations = new Set("dr drs mr mrs ms prof st no vs approx dept ext jr sr fig incl etc tel".split(" "));
const closing = ".!?\"')]\u201D\u2019";
const isSpace = (one: string | undefined) => one !== undefined && /\s/.test(one);

function isAbbreviation(text: string, from: number, dot: number): boolean {
  const word = /[\p{L}.]*$/u.exec(text.slice(from, dot))?.[0] ?? "";
  return word.includes(".") || /^\p{Lu}$/u.test(word) || abbreviations.has(word.toLowerCase());
}

/** Each without the white space around it, in the text's order. */
export function sentencesIn(text: string): Span[] {
  const spans: Span[] = [];
  let start = 0;
  const cut = (end: number) => {
    const part = text.slice(start, end);
    const length = part.trim().length;
    if (length > 0) spans.push({ start: start + part.length - part.trimStart().length, length });
    start = end;
  };
  for (let at = 0; at < text.length; at++) {
    const one = text[at] ?? "";
    if (one === "\n" || one === "\r") {
      cut(at);
      continue;
    }
    if (!".!?".includes(one)) continue;
    let end = at + 1;
    while (end < text.length && closing.includes(text[end] ?? "")) end++;
    // "3.5", "example.com"
    if (end < text.length && !isSpace(text[end])) continue;
    let next = end;
    while (isSpace(text[next])) next++;
    if (next < text.length && (/\p{Ll}/u.test(text[next] ?? "") || (one === "." && isAbbreviation(text, start, at))))
      continue;
    cut(end);
    at = end - 1;
  }
  cut(text.length);
  return spans;
}
