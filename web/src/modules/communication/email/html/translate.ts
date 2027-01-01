// SPDX-License-Identifier: AGPL-3.0-or-later
// The markup of the program's formatted e-mails, and the HTML that it becomes: MarkupEdit of the Windows app, by the same steps in the same
// order. What it makes of many samples stands in markup-samples.json. Lines end with "\n" here.
import { rootOf } from "../../../../app/xml";
import { markAround } from "./within";

/** Why the markup can't become a message. */
export class MarkupFault extends Error {}

const image = /\[\[img:(.+?)\]\]/g;
const table = /\{\|\n[\s\S]+?\n\|\}/g;
const nbsp = "{{nbsp}}";
/** Takes no room: it parts two signs that would be a mark together. */
const nothing = "\u200B";

const plainLines = (text: string): string => text.replace(/\r\n?/g, "\n");

/** "&" stands for itself, and "&<" and "&>" for the signs alone. */
const escaped = (text: string): string =>
  text.replaceAll("&", "&amp;").replaceAll("&amp;<", "&lt;").replaceAll("&amp;>", "&gt;");

/** An address on the web, which isn't a picture of the practice's folder. */
export const isOnWeb = (name: string): boolean => /^\s*https?:\/\/[^\s/]/i.test(name);

/** The pictures that a text names, each once. */
export const picturesIn = (markup: string): string[] => [
  ...new Set(Array.from(markup.matchAll(image), ([, name = ""]) => name)),
];

/** Where the tables stand, which aren't written in by hand. */
export const tablesIn = (markup: string): { from: number; to: number; text: string }[] =>
  Array.from(markup.matchAll(table), (one) => ({ from: one.index, to: one.index + one[0].length, text: one[0] }));

/** The rows of a table, without what stands between them. */
export const rowsOf = (text: string): string[] => text.split(/\{\|\n|\n\|-\n|\n\|\}/).filter(Boolean);

// ---- Plain text as markup --------------------------------------------------------------------------------------------------------------

/** What XML can't hold. */
const unwritable =
  // biome-ignore lint/suspicious/noControlCharactersInRegex: these it is about
  /[\x00-\x08\x0B\x0C\x0E-\x1F\uFFFE\uFFFF]|[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g;

/** Markup that shows exactly this text: nothing in it is a mark. */
export const toPlainMarkup = (text: string): string =>
  plainLines(text)
    .replace(unwritable, " ")
    .replace(/\[(?=\[)|\](?=\])|\{(?=\|)|\|(?=\})|\{(?=\{nbsp\}\})/g, `$&${nothing}`)
    .replace(/[<>]/g, "&$&")
    .replace(/(^|\n)([*#])/g, `$1${nbsp}$2`);

/** The text that such markup shows, or null when it has a mark of its own. */
export function plainOf(markup: string): string | null {
  const text = markup.replace(
    /&([<>])|\{\{nbsp\}\}(?=[*#])|(?<=[[\]{|])\u200B(?=[[\]{|}])/g,
    (_, sign: string | undefined) => sign ?? "",
  );
  return toPlainMarkup(text) === markup ? text : null;
}

/** Where a "*" or "#" would begin a list: at the start of a line, or of a cell. Fields beside it may be filled with nothing. */
function isAtLineStart(before: string): boolean {
  if (/(?:^|\n)(?:\[\w+\])*$/.test(before)) return true;
  const from = before.lastIndexOf("{|\n");
  return from >= 0 && !before.includes("|}", from) && /(?:\n\||\|\|)(?:\[\w+\])*$/.test(before);
}

/**
 * A value that is filled into markup, such as a name into a template, behind the text `before`. It shows as it is there too, and ends no mark,
 * no tag and no address that it stands in.
 */
export function toMarkupValue(value: string, before: string): string {
  const parted = plainLines(value)
    .replace(/[[\]{|}]|!(?=!|$)|&$/g, `${nothing}$&${nothing}`)
    .replace(/\u200B+/g, nothing);
  const within = (text: string) => toPlainMarkup(` ${text}`).slice(1);
  const mark = markAround(before);
  const isInName = /\[\[(?:img:(?:(?!\]\])[\s\S])*|(?:color|font):(?:(?!\]\]|\|)[\s\S])*)$/.test(before);
  if (!mark && !isInName) return isAtLineStart(before) ? toPlainMarkup(parted) : within(parted);
  const text = within(parted.replaceAll("\n", " "));
  if (!isInName && /^(?:href|src)$/i.test(mark?.attribute ?? ""))
    return text.replaceAll('"', "%22").replaceAll("'", "%27");
  const quote = isInName ? '"' : mark?.quote;
  const without = quote === "'" ? text : text.replaceAll('"', "\u201D");
  return quote === '"' ? without : without.replaceAll("'", "\u2019");
}

/** The same in finished HTML. */
export const toHtmlValue = (value: string): string =>
  plainLines(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;")
    .replaceAll("[", "&#91;");

// ---- Markup as HTML --------------------------------------------------------------------------------------------------------------------

/** "[[" that no "]]" ends. */
function unclosed(markup: string): string[] {
  const open: number[] = [];
  for (let at = 0; at + 1 < markup.length; at++) {
    const two = markup.slice(at, at + 2);
    if (two === "[[") open.push(at);
    else if (two === "]]") open.pop();
    else continue;
    at++;
  }
  return open.map((from, index) => {
    const text = markup.slice(from, open[index + 1]);
    return text.length > 50 ? `${text.slice(0, 50)}...` : text;
  });
}

/** `[[color:red|text]]` and `[[font:courier|text]]`. */
const dressed = (html: string, mark: string, style: string): string =>
  html.replace(new RegExp(`\\[\\[${mark}:[\\s\\S]*?\\]\\]`, "g"), (whole) => {
    const [name = "", ...words] = whole.split("|");
    const [, value, more] = name.split(":");
    if (words.length === 0 || value === undefined || more !== undefined) return whole;
    return `<span style="${style}:${value};">${words.join("|").replace(/\]+$/, "")}</span>`;
  });

/** `isFirst`: a line break that the whole text begins with is kept. */
function paragraph(text: string, isFirst: boolean, endsWithBreak = false): string {
  let inside = text.startsWith("\n") && !isFirst ? text.slice(1) : text;
  if (inside === "") return "";
  if (inside.endsWith("\n") && !endsWithBreak) inside = inside.slice(0, -1);
  // Spaces before a tag would be lost.
  if (/^ +</.test(inside)) inside = nbsp + inside.slice(1);
  return `<p>${inside.replaceAll("\n", "<br/>")}</p>`
    .replaceAll("<p> ", `<p>${nbsp}`)
    .replaceAll("<br/> ", `<br/>${nbsp}`)
    .replaceAll("<br/></p>", `<br/>${nbsp}</p>`);
}

function tableHtml(text: string): string {
  let widths: string[] = [];
  const rows = rowsOf(text).map((row) => {
    if (row.startsWith("!")) {
      const cells = row
        .slice(1)
        .split("!!")
        .map((cell) => {
          const [, width, words] = /^Width="(\d+)"\|([\s\S]*)$/.exec(cell) ?? [];
          return { width, words: words ?? cell };
        });
      widths = cells.flatMap(({ width }) => width ?? []);
      const heads = cells.map(
        ({ width, words }) => `<th${width ? ` Width="${width}"` : ""}>${paragraph(words, false)}</th>\n`,
      );
      return `<tr>\n${heads.join("")}</tr>\n`;
    }
    if (row.trim() === "|-") return "";
    const cells = row
      .slice(1)
      .split("||")
      .map((cell, at) => {
        if (widths[at] === undefined)
          throw new MarkupFault("A row of a table has more cells than the table has columns.");
        return `<td Width="${widths[at]}">${paragraph(cell, true, true)}</td>\n`;
      });
    return `<tr>\n${cells.join("")}</tr>\n`;
  });
  return `<table>\n${rows.join("")}</table>`;
}

/** Between the lines of a list there is a break already: of each group of breaks there one goes. */
function oneBreakLess(content: string): string {
  const starts = [content.indexOf("<ol>"), content.indexOf("<ul>")].filter((at) => at >= 0);
  const end = Math.max(content.lastIndexOf("</ol>"), content.lastIndexOf("</ul>"));
  if (starts.length === 0 || end < 0) return content;
  const from = Math.min(...starts);
  const list = content.slice(from, end + 5);
  const less = list
    .split("<br/>")
    .map((part) => part || "<br/>")
    .join("");
  return content.replaceAll(list, () => less);
}

/** Lines that begin with "*" or "#", also within the cells of a table. */
export function lists(html: string, sign: "*" | "#"): string {
  const [tag, other] = sign === "#" ? (["ol", "*"] as const) : (["ul", "#"] as const);
  const lines = html.split("\n");
  let isWithin = false;
  return lines
    .map((line, at) => {
      if (!line.includes(sign)) return line;
      const cell = /<td Width="\d+"><p>(.+)<\/p><\/td>/.exec(line)?.[1];
      if (cell) {
        let content = lists(cell.replaceAll("<br/>", "\n"), sign);
        if (content.includes(other)) content = lists(content, other);
        const less = oneBreakLess(content.replaceAll("\n", "<br/>"));
        return line.replace(`<p>${cell}</p>`, () => `<p>${less}</p>`);
      }
      const [, start = "", inside = "", end = ""] = /^(<body>)?([\s\S]*?)(<\/body>)?$/.exec(line) ?? [];
      if (!inside.startsWith(sign)) return line;
      const before = isWithin ? "" : `<${tag}>`;
      isWithin = at + 1 < lines.length && Boolean(lines[at + 1]?.startsWith(sign));
      const after = isWithin ? "" : `</${tag}>`;
      return `${start}${before}<li><span class="ListItemContent">${inside.slice(1)}</span></li>${after}${end}`;
    })
    .join("\n");
}

/** What stands between tags that are blocks by themselves becomes a paragraph. */
function paragraphs(inside: string): string {
  let rest = inside;
  let isFirst = inside.startsWith("\n");
  let done = "";
  let at = 0;
  while (true) {
    at = rest.indexOf("<", at);
    if (at < 0) return done + paragraph(rest, isFirst);
    const tag = /^<(.*?)>/.exec(rest.slice(at))?.[1];
    if (tag === undefined) throw new MarkupFault("Tag definitions cannot contain a return line.");
    if (tag.endsWith("/"))
      throw new MarkupFault(`All elements must have a beginning and ending tag. Unexpected tag: <${tag}>`);
    const name = tag.split(" ").find(Boolean) ?? "";
    const close = `</${name}>`;
    const end = rest.indexOf(close, at);
    if (end < 0) throw new MarkupFault(`No ending tag: <${tag}>`);
    if (!/^(?:h[1-3]|ol|ul|table|img)$/.test(name)) {
      at = end + close.length;
      continue;
    }
    if (at > 0) {
      done += paragraph(rest.slice(0, at), isFirst);
      isFirst = false;
    }
    const block = rest.slice(at, end + close.length);
    done += name === "img" ? paragraph(block, isFirst) : block;
    rest = rest.slice(end + close.length);
    at = 0;
  }
}

const inText = (text: string) => text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
const inValue = (text: string) =>
  inText(text).replaceAll('"', "&quot;").replaceAll("\n", "&#xA;").replaceAll("\t", "&#x9;");
/** What was read, written again: each tag in the one way that all mail programs read. */
function written(element: Element): string {
  const attributes = Array.from(element.attributes, ({ name, value }) => ` ${name}="${inValue(value)}"`).join("");
  const inside = Array.from(element.childNodes, (one) =>
    one.nodeType === Node.ELEMENT_NODE
      ? written(one as Element)
      : one.nodeType === Node.TEXT_NODE || one.nodeType === Node.CDATA_SECTION_NODE
        ? inText(one.nodeValue ?? "")
        : "",
  ).join("");
  const { tagName } = element;
  return /^(?:br|hr)$/i.test(tagName)
    ? `<${tagName}${attributes} />`
    : `<${tagName}${attributes}>${inside}</${tagName}>`;
}

/**
 * The whole message. `master` is the practice's Master Template, with `@@@body@@@` where the text stands; without it, the text alone.
 * Throws a `MarkupFault` for markup that isn't right.
 */
export function toHtml(text: string, master: string | null): string {
  const markup = plainLines(text);
  let html = `<body>${escaped(markup)}</body>`;
  const fault = tagFault(markup);
  if (fault || !rootOf(html))
    throw new MarkupFault(fault ?? 'A tag isn\'t written as it should be: <a href="https://example.com">words</a>.');
  const open = unclosed(markup);
  if (open.length > 0)
    throw new MarkupFault(`The following have unclosed brackets: ${open.map((one) => `"${one}"`).join(", ")}`);
  html = html.replace(image, (_, name: string) => `<img src="${name.replaceAll("\\", "/")}"></img>`);
  html = dressed(html, "color", "color");
  html = dressed(html, "font", "font-family");
  html = html.replace(table, tableHtml);
  html = lists(lists(html, "*"), "#");
  const root = rootOf(`<body>${paragraphs(html.slice("<body>".length, -"</body>".length))}</body>`);
  if (!root) throw new MarkupFault("Two marks overlap. One has to end before the other does, or stand within it.");
  const body = written(root)
    .replaceAll("  ", "&nbsp;&nbsp;")
    .replaceAll("<td></td>", "<td>&nbsp;</td>")
    .replaceAll("<th></th>", "<th>&nbsp;</th>")
    .replaceAll(nbsp, "&nbsp;")
    .replaceAll("<p></p>", "<p>&nbsp;</p>");
  return master === null ? body : master.replaceAll("@@@body@@@", () => body);
}

/** Around the text of a formatted message, when it has the place for it: without, the message would be empty. */
export const masterOf = (template: string): string | null => (template.includes("@@@body@@@") ? template : null);

/** The markup of a message that is stored already. Null: it can't be read, and its text shows. */
export function asSent(markup: string, template: string): string | null {
  try {
    return toHtml(markup, masterOf(template));
  } catch (error) {
    if (error instanceof MarkupFault) return null;
    throw error;
  }
}

// ---- What is wrong with the tags -------------------------------------------------------------------------------------------------------

/** Counted from one. */
export const lineAt = (text: string, at: number): number => text.slice(0, at).split("\n").length;

/** The first tag without its end, or the first end without its tag. */
function tagFault(markup: string): string | null {
  const open: { name: string; at: number }[] = [];
  for (const one of markup.matchAll(/(?<!&)<(\/?)([^\s<>/]*)([^<>]*)(>?)/g)) {
    const [whole, slash, name = "", , end] = one;
    const line = `Line ${lineAt(markup, one.index)}: `;
    if (!end || !/^[a-z_][\w:.-]*$/i.test(name))
      return `${line}"${whole.slice(0, 30)}" is no tag. Write "&<" where the sign itself is meant.`;
    if (whole.endsWith("/>")) continue;
    if (!slash) open.push({ name, at: one.index });
    else if (open.at(-1)?.name === name) open.pop();
    else return `${line}</${name}> ends nothing that is open there.`;
  }
  const last = open.at(-1);
  if (last) return `Line ${lineAt(markup, last.at)}: <${last.name}> has no end. Write </${last.name}> behind it.`;
  return null;
}
