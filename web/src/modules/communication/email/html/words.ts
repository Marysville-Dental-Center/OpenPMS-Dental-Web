// SPDX-License-Identifier: AGPL-3.0-or-later
// What in the text of a formatted e-mail can't become one, in words for whoever writes it: the line, what is wrong, and the mark. MarkupCheck of
// the Windows app, with its words, as staff work with both programs. Asked only after the translation has failed, so it refuses nothing by itself.
import { rootOf } from "../../../../app/xml";
import { beginsMark } from "./within";

/** The text as it is read: lines end with "\n" alone, the line end of Shift+Enter is one, and what no HTML can hold is a space. */
export const normalized = (markup: string): string =>
  markup.replace(/\r\n?|\v/g, "\n").replace(
    // biome-ignore lint/suspicious/noControlCharactersInRegex: these it is about
    /[\x00-\x08\x0C\x0E-\x1F\uFFFE\uFFFF]|[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g,
    " ",
  );

/** The text as XML: its marks are elements, and everything else is text. "&<" and "&>" are the signs alone. */
export const asXml = (text: string): string =>
  text
    .replaceAll("&", "&amp;")
    .replaceAll("&amp;<", "&lt;")
    .replaceAll("&amp;>", "&gt;")
    .replace(new RegExp(`<(?!${beginsMark})`, "g"), "&lt;")
    .replaceAll("]]>", "]]&gt;");

/** Where a "[[" stands that no "]]" ends. */
export function openBrackets(text: string): number[] {
  const open: number[] = [];
  for (let at = 0; at + 1 < text.length; at++) {
    const two = text.slice(at, at + 2);
    if (two === "[[") open.push(at);
    else if (two === "]]") open.pop();
    else continue;
    at++;
  }
  return open;
}

/** Counted from one. */
export const lineAt = (text: string, at: number): number => text.slice(0, at).split("\n").length;

const start = new RegExp(`<([A-Za-z][^\\s<>/]*)((?:"[^"]*"|'[^']*'|&[<>]|(?<!&)<(?!${beginsMark})|[^"'<>])*)>`, "y");
const end = /<\/([^\s<>]*)\s*>/y;
const attributes = /^(?:\s+[A-Za-z_][\w.:-]*\s*=\s*(?:"[^"]*"|'[^']*'))*\s*$/;
const style = /\[\[(color|font):[^:|[\]]*\|/y;
const image = /\[\[img:[^\n]+?\]\]/y;
/** In HTML these stand alone. */
const alone = /^(?:br|hr|img|input|meta|link|wbr)$/i;
/** These are taken as they are, with what is in them. */
const wholes = /^(?:h[1-3]|ol|ul|table)$/;

/** A mark that has begun. `isStyle`: a color or a font. */
interface Open {
  name: string;
  at: number;
  isStyle: boolean;
}
interface Span {
  from: number;
  to: number;
}

const said = (line: number, words: string, mark: string): string => {
  const shown = mark.replace(/\s+/g, " ").trim();
  return `Line ${line}: ${words}: ${shown.length > 50 ? `${shown.slice(0, 50)}...` : shown}`;
};
/** With the mark that begins there: to its own end, or for brackets to the end of the line. */
function say(text: string, at: number, words: string): string {
  const rest = text.slice(at);
  const mark = (rest.startsWith("<") ? /^<(?:!--[\s\S]*?-->|[^<>]*>?)/ : /^[^\n]*/).exec(rest)?.[0] ?? "";
  return said(lineAt(text, at), words, mark);
}
const sayAlone = (text: string, at: number, name: string): string =>
  say(
    text,
    at,
    /^br$/i.test(name)
      ? "for a new line, press Enter instead of this mark"
      : `this mark needs an end of its own, </${name}>`,
  );
/** `next`: what it should have ended before; "" when nothing ends it at all. */
function sayOpen(text: string, { name, at, isStyle }: Open, next: string): string {
  if (!isStyle && alone.test(name)) return sayAlone(text, at, name);
  return say(text, at, next ? `this mark must end before ${next}` : "this mark has no end");
}

const isInList = (text: string, at: number): boolean => /^[*#]/.test(text.slice(text.lastIndexOf("\n", at) + 1));
function isInTable(text: string, at: number): boolean {
  const from = text.lastIndexOf("{|\n", at);
  return from >= 0 && text.indexOf("\n|}", from) > at;
}

/** The first mark that is wrong by itself or doesn't fit the others, or else all that begin and end. */
function marksOf(text: string): string | Span[] {
  const whole: Span[] = [];
  const open: Open[] = [];
  const [bracket] = openBrackets(text);
  const match = (what: RegExp, from: number) => {
    what.lastIndex = from;
    return what.exec(text);
  };
  let at = 0;
  while (at < text.length) {
    if (at === bracket) return say(text, at, "these brackets have no end");
    const here = text.slice(at, at + 2);
    if (here === "&<" || here === "&>") {
      at += 2;
      continue;
    }
    const picture = match(image, at);
    if (picture) {
      at += picture[0].length;
      continue;
    }
    const [dress, dressName = ""] = match(style, at) ?? [];
    if (dress && !open.some(({ isStyle, name }) => isStyle && name === dressName)) {
      open.push({ name: dressName, at, isStyle: true });
      at += dress.length;
      continue;
    }
    const last = open.at(-1);
    if (here === "]]") {
      const begun = open.findLast(({ isStyle }) => isStyle);
      if (begun && last) {
        if (begun !== last) return sayOpen(text, last, "]]");
        whole.push({ from: begun.at, to: at });
        open.pop();
      }
      at += 2;
      continue;
    }
    if (!/^<[A-Za-z/!?]/.test(here)) {
      at += 1;
      continue;
    }
    if (/[!?]/.test(here)) return say(text, at, "this can't be part of an e-mail");
    const isEnd = here === "</";
    const [tag, name = "", more = ""] = match(isEnd ? end : start, at) ?? [];
    if (!tag) return say(text, at, "this mark isn't finished (to show a < as text, write &<)");
    if (tag.includes("\n") && !open.some((one) => wholes.test(one.name)))
      return say(text, at, "a mark must stand on one line");
    if (isEnd) {
      if (last && !last.isStyle && last.name === name) {
        whole.push({ from: last.at, to: at });
        open.pop();
        at += tag.length;
        continue;
      }
      if (last && open.some((one) => !one.isStyle && one.name === name)) return sayOpen(text, last, tag);
      if (last && last.name.toLowerCase() === name.toLowerCase())
        return say(text, last.at, `this mark and its end must be written alike, with ${tag}`);
      return say(text, at, "this mark ends nothing");
    }
    const isWhole = more.endsWith("/");
    if (!attributes.test(isWhole ? more.slice(0, -1) : more))
      return say(text, at, 'what stands in this mark must be written as name="value"');
    if (!isWhole) open.push({ name, at, isStyle: false });
    else if (open.length === 0 && !isInList(text, at) && !isInTable(text, at)) return sayAlone(text, at, name);
    at += tag.length;
  }
  // Of several, the innermost is the one that was forgotten.
  const last = open.at(-1);
  return last ? sayOpen(text, last, "") : whole;
}

/** The line of the first mark that no XML takes, such as one with a prefix. */
function unreadableLine(text: string): number {
  for (const { 0: tag, index } of text.matchAll(new RegExp(start.source, "g")))
    if (!rootOf(asXml(tag.replace(/\/?>$/, "/>")))) return lineAt(text, index);
  return 1;
}

/** For a text that couldn't become an e-mail. */
export function wordsOf(markup: string): string {
  const text = normalized(markup);
  const marks = marksOf(text);
  if (typeof marks === "string") return marks;
  if (!rootOf(`<body>${asXml(text)}</body>`)) {
    const line = unreadableLine(text);
    return said(line, "this can't be read as a mark of an e-mail", text.split("\n")[line - 1] ?? "");
  }
  for (const { from, to } of marks) {
    const inside = text.slice(from, to);
    if (/\n[*#|]|\|\||!!/.test(inside) || (isInList(text, from) && inside.includes("\n")))
      return say(
        text,
        from,
        "this mark must end in the line of the list, or in the cell of the table, where it begins",
      );
  }
  const [first] = marks;
  return first
    ? say(text, first.from, "from this mark on, the marks don't fit together")
    : "The marks of this text don't fit together.";
}
