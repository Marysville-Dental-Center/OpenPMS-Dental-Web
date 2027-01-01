// SPDX-License-Identifier: AGPL-3.0-or-later
// The markup of the practice's own e-mails ("HTML" as their type), read for a look at it (MarkupEdit.TranslateToXhtml): a few tags, [[color:red|…]],
// [[font:courier|…]], [[img:…]], lists with * and #, and tables. What comes out are names and words. The page makes its own elements of them, so nothing
// of a text ever gets into the page as markup: no script, no address, no picture from elsewhere.
import { areTagsClosed, rootOf } from "./xml";

const tags = [
  "b",
  "i",
  "u",
  "strong",
  "em",
  "div",
  "p",
  "h1",
  "h2",
  "h3",
  "ol",
  "ul",
  "li",
  "table",
  "tr",
  "th",
  "td",
] as const;
type Tag = (typeof tags)[number];
const isTag = (name: string): name is Tag => (tags as readonly string[]).includes(name);
const blocks: ReadonlySet<string> = new Set(["div", "p", "h1", "h2", "h3", "ol", "ul", "table"]);

export type Part =
  | string
  | { is: Tag | "span" | "br"; color?: string; font?: string; of: readonly Part[] }
  /** Where a link stands. It leads nowhere here. */
  | { is: "link"; of: readonly Part[] }
  | { is: "picture"; name: string };

/** As much as a color or a font needs; anything else isn't taken. */
const plain = /^[\w #,.'()%-]{1,80}$/;
const named = (style: string, name: string): string | undefined => {
  const value = new RegExp(`(?:^|;)\\s*${name}\\s*:\\s*([^;"]+)`, "i").exec(style)?.[1]?.trim();
  return value && plain.test(value) ? value : undefined;
};

/** The lines of a table: "{|", "!Width="100"|Head!!Head", "|-", "|Cell||Cell", "|}". */
function tableOf(lines: readonly string[]): string {
  const cell = (tag: "th" | "td") => (text: string) => `<${tag}>${text.replace(/^Width="\d*"\|/, "")}</${tag}>`;
  const row = (line: string) => {
    if (line.startsWith("!")) return `<tr>${line.slice(1).split("!!").map(cell("th")).join("")}</tr>`;
    return line.startsWith("|") && line.trim() !== "|-"
      ? `<tr>${line.slice(1).split("||").map(cell("td")).join("")}</tr>`
      : "";
  };
  return `<table>${lines.map(row).join("")}</table>`;
}

/** Lists and tables are lines of their own; the rest stays as it is. */
function withBlocks(text: string): string {
  const out: string[] = [];
  const lines = text.replace(/\r\n?/g, "\n").split("\n");
  for (let at = 0; at < lines.length; at++) {
    const line = lines[at] ?? "";
    if (line.trim() === "{|") {
      const end = lines.findIndex((one, place) => place > at && one.trim() === "|}");
      if (end > 0) {
        out.push(tableOf(lines.slice(at + 1, end)));
        at = end;
        continue;
      }
    }
    const sign = line[0];
    if (sign === "*" || sign === "#") {
      const from = at;
      while (lines[at + 1]?.startsWith(sign)) at++;
      const items = lines.slice(from, at + 1).map((one) => `<li>${one.slice(1)}</li>`);
      const list = sign === "*" ? "ul" : "ol";
      out.push(`<${list}>${items.join("")}</${list}>`);
      continue;
    }
    out.push(line);
  }
  return out.join("\n");
}

const escaped = (text: string) =>
  text.replaceAll("&", "&amp;").replaceAll("&amp;<", "&lt;").replaceAll("&amp;>", "&gt;");
const withSpans = (text: string): string =>
  text
    .replace(/\[\[img:([^[\]<>"]*?)\]\]/gi, (_, name: string) => `<img alt="${name}"></img>`)
    .replace(
      /\[\[(color|font(?:-family)?):([^|[\]<>"]*)\|([^[\]]*?)\]\]/gi,
      (_, kind: string, value: string, inner: string) => {
        const name = kind.toLowerCase() === "color" ? "color" : "font-family";
        return `<span style="${name}:${value};">${inner}</span>`;
      },
    );

function partsOf(node: Node): readonly Part[] {
  const all: Part[] = [];
  let isAfterBlock = false;
  for (const one of node.childNodes) {
    if (one.nodeType === Node.TEXT_NODE) {
      // The end of a line that only ended a heading, a list or a table is no line of its own.
      const text = isAfterBlock ? (one.nodeValue ?? "").replace(/^\n/, "") : (one.nodeValue ?? "");
      if (text) all.push(text.replaceAll("{{nbsp}}", "\u00a0"));
      isAfterBlock = false;
    } else if (one instanceof Element) {
      const name = one.localName.toLowerCase();
      isAfterBlock = blocks.has(name);
      if (name === "script" || name === "style") continue;
      const of = partsOf(one);
      if (name === "br") all.push({ is: "br", of: [] });
      else if (name === "img") all.push({ is: "picture", name: one.getAttribute("alt") || "picture" });
      else if (name === "a") all.push({ is: "link", of });
      else if (isTag(name)) all.push({ is: name, of });
      else {
        const style = one.getAttribute("style") ?? "";
        const color = named(style, "color");
        const font = named(style, "font-family");
        all.push({ is: "span", ...(color && { color }), ...(font && { font }), of });
      }
    }
  }
  return all;
}

/** `null`: its tags aren't whole, so it can't be shown, nor sent. `isRaw`: HTML as it was written, without the markup of the practice's own. */
export function formattedOf(body: string, { isRaw = false } = {}): readonly Part[] | null {
  if (!isRaw && !areTagsClosed(body)) return null;
  const root = rootOf(`<body>${isRaw ? body : withSpans(withBlocks(escaped(body)))}</body>`);
  return root && partsOf(root);
}
