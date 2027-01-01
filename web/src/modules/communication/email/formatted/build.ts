// SPDX-License-Identifier: AGPL-3.0-or-later
// Puts a formatted message into the document of its closed frame (Formatted.tsx). Everything in it comes from outsiders, so nothing is copied:
// each element is made anew, only of the kinds named here, with only the attributes and the styles named here. What isn't named doesn't
// exist. No text of the message is ever given to the browser as markup.
import type { Markup, Tag } from "./markup";

/**
 * A picture of the message: inside it ("cid:", "data:"), somewhere on the web (away.ts), or of the practice's folder, by its name alone. It has no source
 * until somebody gives it one.
 */
export interface Picture {
  element: HTMLImageElement;
  kind: "inside" | "web" | "folder";
  source: string;
}

export interface Built {
  pictures: Picture[];
  /**
   * Where each link leads. It stands here alone: the element has no address, so the browser has none to offer in its own menu or to drag, and
   * nobody gets there but through the question.
   */
  links: ReadonlyMap<Element, string>;
}

const kept = new Set(
  "a abbr address article aside b bdi bdo big blockquote br caption center cite code col colgroup dd del dfn div dl dt em figcaption figure font footer h1 h2 h3 h4 h5 h6 header hr i img ins kbd li main mark nav ol p pre q s samp section small span strike strong sub sup table tbody td tfoot th thead time tr tt u ul var wbr".split(
    " ",
  ),
);

const size = /^\d{1,4}(?:\.\d+)?(?:%|px)?$/;
const colour = /^#?[a-z\d]{1,30}$/i;
const word = /^[a-z-]{1,20}$/i;
const attributes: Readonly<Record<string, RegExp>> = {
  align: word,
  valign: word,
  dir: /^(?:ltr|rtl|auto)$/i,
  lang: /^[a-z\d-]{1,20}$/i,
  width: size,
  height: size,
  border: size,
  cellpadding: size,
  cellspacing: size,
  colspan: /^\d{1,3}$/,
  rowspan: /^\d{1,3}$/,
  span: /^\d{1,3}$/,
  start: /^-?\d{1,6}$/,
  size: /^[+-]?\d{1,2}$/,
  color: colour,
  bgcolor: colour,
  face: /^[\w ,'-]{1,200}$/,
  type: /^[1aAiI]$|^(?:disc|circle|square)$/,
  nowrap: /^(?:nowrap)?$/i,
  noshade: /^(?:noshade)?$/i,
  // Only the message's own styles can mean them: it has the frame to itself.
  class: /^[\s\S]{1,500}$/,
  id: /^\S{1,100}$/,
  title: /^[\s\S]{1,500}$/,
  alt: /^[\s\S]{1,500}$/,
};

/** By how they begin, each alone or with a "-" after it. What places a thing over others, moves it or fetches something isn't among them. */
const styles =
  /^(?:color|background-color|font|line-height|letter-spacing|word|white-space|text|vertical-align|(?:min-|max-)?(?:width|height|inline-size|block-size)|margin|padding|border|display|visibility|opacity|overflow|float|clear|table-layout|caption-side|empty-cells|list-style|direction|unicode-bidi|box-sizing|hyphens|overflow-wrap)(?:-[a-z-]+)?$/;
/** A value that could fetch something, or take its words from elsewhere. */
const reaches = /url|image|src|element|var\(|env\(|attr\(|expression|paint|[\\<@]/i;

const isFine = (name: string, value: string): boolean =>
  value !== "" && styles.test(name) && !/image|source/.test(name) && !reaches.test(value);

/** The browser has read them and says them in its own words, so no odd spelling is left in them. */
function* cleanStyles(from: CSSStyleDeclaration): Generator<[name: string, value: string, priority: string]> {
  for (const name of Array.from(from)) {
    const value = from.getPropertyValue(name);
    if (isFine(name, value)) yield [name, value, from.getPropertyPriority(name)];
  }
}

interface RuleLike {
  selectorText?: string;
  style?: CSSStyleDeclaration;
  media?: MediaList;
  cssRules?: CSSRuleList;
}
function rulesOf(rules: CSSRuleList, level = 0): string[] {
  return Array.from(rules as Iterable<RuleLike>).flatMap(({ selectorText, style, media, cssRules }) => {
    if (selectorText !== undefined && style) {
      const said = Array.from(cleanStyles(style), ([name, value, how]) => `${name}:${value}${how && ` !${how}`}`);
      if (said.length === 0 || /[{}@<\\]/.test(selectorText)) return [];
      // For the browser a link without an address is none.
      return [`${selectorText.replace(/:(?:any-)?link\b/g, "[role=link]")}{${said.join(";")}}`];
    }
    // Of the rules with an "@" only those for narrow and wide windows. None brings a font or another sheet.
    if (!media || !cssRules || level > 0 || !/^[\w\s:().,-]*$/.test(media.mediaText)) return [];
    return [`@media ${media.mediaText}{${rulesOf(cssRules, 1).join("")}}`];
  });
}

/** Where a link leads, or nothing when it leads nowhere that is opened. An address without "https://" counts as one of the web. */
export function leadsTo(href: string): URL | null {
  // biome-ignore lint/suspicious/noControlCharactersInRegex: the browser would leave them out too
  const plain = href.replace(/[\x00-\x20]+/g, "");
  const whole = /^(?:[a-z\d-]+\.)+[a-z]{2,}(?::\d+)?(?:[/?#]|$)/i.test(plain) ? `https://${plain}` : plain;
  try {
    const url = new URL(whole);
    return ["https:", "http:", "mailto:", "tel:"].includes(url.protocol) ? url : null;
  } catch {
    return null;
  }
}

const bare = (host: string) => host.toLowerCase().replace(/^www\./, "");
/** The words of a link name one place and it leads to another: the other, to be written behind them. */
export function otherPlace(words: string, to: URL): string | null {
  const said = /^\s*(?:https?:\/\/)?((?:[a-z\d-]+\.)+[a-z]{2,})(?:[:/?#]|\s*$)/i.exec(words)?.[1];
  return said && /^https?:$/.test(to.protocol) && bare(said) !== bare(to.hostname) ? to.host : null;
}

const wordsIn = (tag: Tag): string => tag.inside.map((one) => (typeof one === "string" ? one : wordsIn(one))).join("");

export function build(doc: Document, { styles: sheets, body }: Markup): Built {
  const pictures: Picture[] = [];
  const links = new Map<Element, string>();
  const Sheet = (doc.defaultView as (Window & typeof globalThis) | null)?.CSSStyleSheet;
  // Reads styles and belongs to no page, so nothing in it is ever fetched or drawn.
  const reader = doc.implementation.createHTMLDocument("").createElement("span");
  /** A long message says the same few styles again and again. */
  const known = new Map<string, readonly (readonly [name: string, value: string, priority: string])[]>();
  const stylesIn = (said: string) => {
    const before = known.get(said);
    if (before) return before;
    reader.style.cssText = said;
    const clean = [...cleanStyles(reader.style)];
    known.set(said, clean);
    return clean;
  };

  const dress = (element: HTMLElement, from: ReadonlyMap<string, string>) => {
    for (const [name, value] of from) {
      if (Object.hasOwn(attributes, name) && attributes[name]?.test(value.trim()))
        element.setAttribute(name, value.trim());
    }
    const style = from.get("style");
    if (style) for (const [name, value, how] of stylesIn(style)) element.style.setProperty(name, value, how);
  };
  const fill = (into: HTMLElement, tag: Tag) => {
    for (const one of tag.inside) {
      if (typeof one === "string") into.append(doc.createTextNode(one));
      // Of a kind that isn't named here only what is in it.
      else if (kept.has(one.name)) into.append(made(one));
      else fill(into, one);
    }
  };
  const made = (tag: Tag): HTMLElement => {
    const element = doc.createElement(tag.name);
    dress(element, tag.attributes);
    fill(element, tag);
    if (tag.name === "a") {
      const to = leadsTo(tag.attributes.get("href") ?? "");
      if (!to) return element;
      links.set(element, to.href);
      element.setAttribute("role", "link");
      element.tabIndex = 0;
      element.title = to.href;
      const other = otherPlace(wordsIn(tag), to);
      if (other) {
        const mark = doc.createElement("strong");
        mark.append(doc.createTextNode(` [leads to ${other}]`));
        element.append(mark);
      }
    }
    if (tag.name === "img") {
      const source = (tag.attributes.get("src") ?? "").trim();
      const kind = /^(?:cid|data):/i.test(source)
        ? "inside"
        : /^(?:https?:)?\/\//i.test(source)
          ? "web"
          : /^[^:/\\][^:]*$/.test(source)
            ? "folder"
            : null;
      if (kind) pictures.push({ element: element as HTMLImageElement, kind, source });
    }
    return element;
  };

  doc.body.replaceChildren();
  dress(doc.body, body.attributes);
  fill(doc.body, body);
  if (!Sheet) return { pictures, links };
  const usual = new Sheet();
  usual.replaceSync(
    ":root{color-scheme:light}body{margin:12px;color:#000;font:14px/1.45 system-ui,sans-serif;overflow-wrap:break-word}:where([role=link]){color:#0b57d0;text-decoration:underline;cursor:pointer}table{font-size:inherit;color:inherit}img{max-width:100%}",
  );
  doc.adoptedStyleSheets = [usual];
  if (sheets.length > 0) {
    const read = new Sheet();
    const clean = new Sheet();
    read.replaceSync(sheets.join("\n").replace(/<!--|-->/g, ""));
    clean.replaceSync(rulesOf(read.cssRules).join("\n"));
    doc.adoptedStyleSheets = [usual, clean];
  }
  return { pictures, links };
}
