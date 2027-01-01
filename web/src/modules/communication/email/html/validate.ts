// SPDX-License-Identifier: AGPL-3.0-or-later
// What Edit HTML refuses to keep (MarkupL.ValidateMarkup). Whole HTML (`RawHtml`) isn't checked: whoever writes it answers for it.
import { isOnWeb, lineAt, MarkupFault, picturesIn, rowsOf, tablesIn, toHtml } from "./translate";

const listFaults = (line: string): string | null => {
  const plain = line.trim();
  const sign = plain[0];
  if (sign !== "*" && sign !== "#") return null;
  const name = sign === "*" ? "Stars" : "Hashes";
  if (!line.startsWith(sign)) return `${name} used for lists may not have a space before them.`;
  return plain.startsWith(`${sign} `) ? `${name} used for lists may not have a space after them.` : null;
};

const markFault = (mark: string): string | null => {
  if (mark.includes('"') && !/^\[\[(?:color|font):/.test(mark)) return `Link cannot contain double quotes: ${mark}`;
  return mark.includes("|") && !/^\[\[(?:img|keywords|file|folder|list|color|font):/.test(mark)
    ? `Internal link cannot contain a pipe character: ${mark}`
    : null;
};

function tableFault(text: string): string | null {
  const [head = "", ...rows] = rowsOf(text);
  if (!head.startsWith("!"))
    return "The second line of a table markup section must start with ! to indicate column headers.";
  if (head.startsWith("! ")) return "In the table, at line 2, there cannot be a space after the first !";
  if (
    !head
      .slice(1)
      .split("!!")
      .every((cell) => /^Width="\d+"\|/.test(cell))
  )
    return 'In the table markup, each header must be formatted like this: Width="#"|...';
  const wrong = rows.find((row) => !row.startsWith("|"));
  return wrong === undefined ? null : `Table rows must start with |. This was found instead: ${wrong}`;
}

/** Why the markup can't be kept or sent, or null. Whether its pictures are there is for `missingPicture` to say. */
export function markupFault(markup: string): string | null {
  const at = (index: number, words: string) => `Line ${lineAt(markup, index)}: ${words}`;
  for (const { 0: tag, index } of markup.matchAll(/(?<!&)<[^<>]*>/g))
    if (tag.includes("\n"))
      return at(index, `Tag definitions cannot contain a return line: ${tag.replaceAll("\n", "")}`);
  for (const { 0: mark, index } of markup.matchAll(/\[\[.*?\]\]/g)) {
    const fault = markFault(mark);
    if (fault) return at(index, fault);
  }
  try {
    toHtml(markup, null);
  } catch (error) {
    if (error instanceof MarkupFault) return error.message;
    throw error;
  }
  for (const [index, line] of markup.split("\n").entries()) {
    const fault = listFaults(line);
    if (fault) return `Line ${index + 1}: ${fault}`;
  }
  for (const { text, from } of tablesIn(markup)) {
    const fault = tableFault(text);
    if (fault) return at(from, fault);
  }
  return null;
}

/** The first picture that isn't among the practice's e-mail pictures. `has` may ask the server and throw. */
export async function missingPicture(markup: string, has: (name: string) => Promise<boolean>): Promise<string | null> {
  for (const name of picturesIn(markup)) if (!isOnWeb(name) && !(await has(name))) return name;
  return null;
}

const source = /<img\b(?:(?!<img\b)[\s\S])*?(?<![\w-])src\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/gi;
const signs: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', "#39": "'" };

/**
 * What the pictures of a whole HTML text are: the names of those in the practice's folder, and the first that lies somewhere on a computer, where
 * nobody else finds it. Those on the web stay as they are written.
 */
export function picturesOf(html: string): { names: string[]; elsewhere: string | null } {
  const names = new Set<string>();
  let elsewhere: string | null = null;
  for (const [, double, single, bare] of html.matchAll(source)) {
    const text = (double ?? single ?? bare ?? "")
      .replace(/&(amp|lt|gt|quot|#39);/g, (_, name: string) => signs[name] ?? "")
      .trim();
    if (!text || /^(?!file:)[a-z][a-z0-9+.-]+:/i.test(text)) continue;
    if (/^(?:file:|[a-z]:|[\\/])|(?:^|[\\/])\.\.?(?:[\\/]|$)/i.test(text))
      elsewhere ??= text.split(/[\\/]/).at(-1) ?? text;
    else names.add(text.replaceAll("\\", "/"));
  }
  return { names: [...names], elsewhere };
}
