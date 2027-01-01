// SPDX-License-Identifier: AGPL-3.0-or-later
// Texts of the API and of the staff name a record by its number, "claim #456". The references beside them say how staff know it, and that takes the
// number's place on the screen (RecordNameText.cs of the Windows app).
import type { Schemas } from "../api/types";

export type Reference = Schemas["RecordReference"];

/** A piece of a text. Where it is a name: the record, and the words that it stands for. */
export interface Part {
  text: string;
  of?: Reference;
  words?: string;
}

const isPartOfWord = (letter: string | undefined) => letter !== undefined && /[\p{L}\p{N}]/u.test(letter);
const isSentenceStart = (before: string) => /(?:^|[.\n])\s*$/.test(before);

/** Where the words stand in the text as a whole: "task #12" isn't in "task #123". */
function places(text: string, words: string): number[] {
  const found: number[] = [];
  const [all, sought] = [text.toLowerCase(), words.toLowerCase()];
  for (let at = all.indexOf(sought); sought && at >= 0; at = all.indexOf(sought, at + 1))
    if (!isPartOfWord(all[at - 1]) && !isPartOfWord(all[at + sought.length])) found.push(at);
  return found;
}

/**
 * The text with its records by name; `isShort`: where the patient stands beside it already. Without a name, or when the person may not know it, the
 * stored words stay. A name that was put in isn't searched for others.
 */
export function partsOf(
  text: string,
  references: readonly Reference[] = [],
  { isShort = false } = {},
): readonly Part[] {
  const known = references.flatMap((of) => {
    const name = (isShort && of.Short) || of.Name;
    return name && !of.Withheld ? places(text, of.Text).map((at) => ({ at, end: at + of.Text.length, name, of })) : [];
  });
  known.sort((one, other) => one.at - other.at || other.end - one.end);
  const parts: Part[] = [];
  let from = 0;
  for (const { at, end, name, of } of known) {
    if (at < from) continue;
    if (at > from) parts.push({ text: text.slice(from, at) });
    const shown = isSentenceStart(text.slice(0, at)) ? name.charAt(0).toUpperCase() + name.slice(1) : name;
    parts.push({ text: shown, of, words: text.slice(at, end) });
    from = end;
  }
  if (from < text.length) parts.push({ text: text.slice(from) });
  return parts;
}

export const textOf = (parts: readonly Part[]): string => parts.map(({ text }) => text).join("");

/** `partsOf` in one. */
export const named = (
  text: string | null | undefined,
  references?: readonly Reference[],
  how?: { isShort?: boolean },
): string => textOf(partsOf(text ?? "", references, how));

/** A text of a refusal or of its question: the references stand beside it, in lowercase as all of a `Problem`. */
export const namedBeside = ({ references = [] }: Schemas["Problem"], text: string | null | undefined): string =>
  named(
    text,
    references.flatMap(({ kind, num, text, name, withheld }) =>
      // One that names no words of the text changes nothing in it. What is refused is said in any case.
      text
        ? [
            {
              Kind: kind,
              Num: num,
              Text: text,
              ...(name !== undefined && { Name: name }),
              ...(withheld && { Withheld: withheld }),
            },
          ]
        : [],
    ),
  );
