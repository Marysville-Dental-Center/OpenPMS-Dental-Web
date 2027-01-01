// SPDX-License-Identifier: AGPL-3.0-or-later
// The markup of the program's formatted e-mails, and the HTML that it becomes: MarkupEdit of the Windows app, by the same steps in the same
// order, so that both make the same of the same text: markup-samples.json. Lines end with "\n" here.
import { rootOf } from "../../../../app/xml";
import { markAround } from "./within";
import { asXml, normalized, openBrackets, wordsOf } from "./words";

/** Why the markup can't become a message, in words for whoever writes it. */
export class MarkupFault extends Error {}

const image = /\[\[img:(.+?)\]\]/g;
const table = /\{\|\n[\s\S]+?\n\|\}/g;
const nbsp = "{{nbsp}}";
/** Takes no room: it parts two signs that would be a mark together. */
const nothing = "\u200B";

const plainLines = (text: string): string => text.replace(/\r\n?/g, "\n");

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
          const [, width = "", words = cell] = /^Width="(\d*)"\|([\s\S]*)$/.exec(cell) ?? [];
          return { width, words };
        });
      widths = cells.map(({ width }) => width);
      const heads = cells.map(
        ({ width, words }) => `<th${width ? ` Width="${width}"` : ""}>${paragraph(words, false)}</th>\n`,
      );
      return `<tr>\n${heads.join("")}</tr>\n`;
    }
    if (row.trim() === "|-") return "";
    const cells = row
      .slice(1)
      .split("||")
      .map((cell, at) => `<td${widths[at] ? ` Width="${widths[at]}"` : ""}>${paragraph(cell, true, true)}</td>\n`);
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
      const cell = /<td(?: Width="\d+")?><p>(.+)<\/p><\/td>/.exec(line)?.[1];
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

/** Where the element ends that begins at `from`. Others of its name can stand within it, as a color within a font. Less than 0: nowhere. */
function endOf(html: string, from: number, name: string): number {
  let open = 0;
  const tags = new RegExp(`<(/?)${name.replace(/[^\w\s]/g, "\\$&")}(?=[\\s>])[^>]*>`, "g");
  tags.lastIndex = from;
  for (let tag = tags.exec(html); tag; tag = tags.exec(html)) {
    open += tag[1] ? -1 : 1;
    if (open === 0) return tags.lastIndex;
  }
  return -1;
}

/** What stands between tags that are blocks by themselves becomes a paragraph. Null: the tags don't fit together. */
function paragraphs(inside: string): string | null {
  let rest = inside;
  let isFirst = inside.startsWith("\n");
  let done = "";
  let at = 0;
  while (true) {
    at = rest.indexOf("<", at);
    if (at < 0) return done + paragraph(rest, isFirst);
    const tag = /^<(.*?)>/.exec(rest.slice(at))?.[1];
    // With a line break in it, or one that ends itself.
    if (tag === undefined || tag.endsWith("/")) return null;
    const name = tag.split(" ").find(Boolean) ?? "";
    const end = endOf(rest, at, name);
    if (end < 0) return null;
    if (!/^(?:h[1-3]|ol|ul|table|img)$/.test(name)) {
      at = end;
      continue;
    }
    if (at > 0) {
      done += paragraph(rest.slice(0, at), isFirst);
      isFirst = false;
    }
    const block = rest.slice(at, end);
    done += name === "img" ? paragraph(block, isFirst) : block;
    rest = rest.slice(end);
    at = 0;
  }
}

const inText = (text: string) => text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
const textIn = ({ tagName }: Element, text: string) =>
  isLaidOut.test(tagName) && /^[ \t\n]+$/.test(text) ? "\n" : inText(text);
const inValue = (text: string) =>
  inText(text).replaceAll('"', "&quot;").replaceAll("\n", "&#xA;").replaceAll("\t", "&#x9;");
/** These hold no text of their own. Blanks between what they hold are the layout of whoever typed them, and would show above the table. */
const isLaidOut = /^(?:table|thead|tbody|tfoot|tr|colgroup|ul|ol)$/i;
/** What was read, written again: each tag in the one way that all mail programs read. */
function written(element: Element): string {
  const attributes = Array.from(element.attributes, ({ name, value }) => ` ${name}="${inValue(value)}"`).join("");
  const inside = Array.from(element.childNodes, (one) =>
    one.nodeType === Node.ELEMENT_NODE
      ? written(one as Element)
      : one.nodeType === Node.TEXT_NODE || one.nodeType === Node.CDATA_SECTION_NODE
        ? textIn(element, one.nodeValue ?? "")
        : "",
  ).join("");
  const { tagName } = element;
  return /^(?:br|hr)$/i.test(tagName)
    ? `<${tagName}${attributes} />`
    : `<${tagName}${attributes}>${inside}</${tagName}>`;
}

/** The text alone, from <body> to </body>. Null: it can't become one. */
function bodyOf(markup: string, hasPictures = true): string | null {
  let html = `<body>${asXml(markup)}</body>`;
  if (!rootOf(html) || openBrackets(markup).length > 0) return null;
  if (hasPictures) html = html.replace(image, (_, name: string) => `<img src="${name}"></img>`);
  html = dressed(html, "color", "color");
  html = dressed(html, "font", "font-family");
  html = html.replace(table, tableHtml);
  html = lists(lists(html, "*"), "#");
  const inside = paragraphs(html.slice("<body>".length, -"</body>".length));
  const root = inside === null ? null : rootOf(`<body>${inside}</body>`);
  if (!root) return null;
  // Each paragraph, list, table and picture on a line of its own, and nothing added within it: a break between two words would show.
  const blocks = Array.from(root.children, (one) => `\n\t${written(one)}`);
  return `<body>${blocks.join("")}${blocks.length > 0 ? "\n" : ""}</body>`
    .replaceAll("  ", "&nbsp;&nbsp;")
    .replaceAll("<td></td>", "<td>&nbsp;</td>")
    .replaceAll("<th></th>", "<th>&nbsp;</th>")
    .replaceAll(nbsp, "&nbsp;")
    .replaceAll("<p></p>", "<p>&nbsp;</p>");
}

/**
 * The whole message. `master` is the practice's Master Template, with `@@@body@@@` where the text stands; without it, the text alone.
 * Throws a `MarkupFault` for markup that isn't right.
 */
export function toHtml(text: string, master: string | null): string {
  const body = bodyOf(normalized(text));
  if (body === null) throw new MarkupFault(wordsOf(text));
  return master === null ? body : master.replaceAll("@@@body@@@", () => body);
}

/** Why the markup can't become a message, or null. The names of its pictures aren't looked at. */
export const markFault = (text: string): string | null =>
  bodyOf(normalized(text), false) === null ? wordsOf(text) : null;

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
