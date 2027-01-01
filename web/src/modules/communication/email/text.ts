// SPDX-License-Identifier: AGPL-3.0-or-later
// The text of a message that has HTML. Such a message is somebody else's, and nothing of it ever becomes a part of the page: it is read here
// letter by letter, and what comes out is text. So no picture is fetched, no link can be pressed, and nothing runs.

/** What stands in it is not for people. */
const silent = new Set(["head", "style", "script", "title", "noscript", "template", "svg", "math", "object", "iframe"]);
export const blocks = new Set(
  "address article aside blockquote div dl dt dd fieldset figure footer form h1 h2 h3 h4 h5 h6 header hr li main nav ol p pre section table tr ul".split(
    " ",
  ),
);
/** With an empty line before and after. */
const apart = new Set(["p", "h1", "h2", "h3", "h4", "h5", "h6", "blockquote", "table", "ul", "ol"]);

const named: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  copy: "©",
  reg: "®",
  trade: "™",
  hellip: "…",
  ndash: "–",
  mdash: "—",
  lsquo: "‘",
  rsquo: "’",
  ldquo: "“",
  rdquo: "”",
  bull: "•",
  middot: "·",
  deg: "°",
  euro: "€",
  zwnj: "",
  zwj: "",
  shy: "",
};
/** The letters from 160 on, by their names in HTML. */
"nbsp iexcl cent pound curren yen brvbar sect uml copy ordf laquo not shy reg macr deg plusmn sup2 sup3 acute micro para middot cedil sup1 ordm raquo frac14 frac12 frac34 iquest Agrave Aacute Acirc Atilde Auml Aring AElig Ccedil Egrave Eacute Ecirc Euml Igrave Iacute Icirc Iuml ETH Ntilde Ograve Oacute Ocirc Otilde Ouml times Oslash Ugrave Uacute Ucirc Uuml Yacute THORN szlig agrave aacute acirc atilde auml aring aelig ccedil egrave eacute ecirc euml igrave iacute icirc iuml eth ntilde ograve oacute ocirc otilde ouml divide oslash ugrave uacute ucirc uuml yacute thorn yuml"
  .split(" ")
  .forEach((name, at) => {
    named[name] ??= String.fromCodePoint(160 + at);
  });
/** `isValue`: of an attribute, where a name counts only with its `;`, as an address may have "&copy=1" in it. */
export const decoded = (text: string, isValue = false): string =>
  text.replace(/&(?:#(\d{1,7})|#x([\da-f]{1,6})|([a-z][a-z\d]{1,7}));?/gi, (whole, decimal, hex, name) => {
    if (name)
      return isValue && !whole.endsWith(";") ? whole : (named[name] ?? named[String(name).toLowerCase()] ?? whole);
    const code = decimal ? Number(decimal) : Number.parseInt(hex, 16);
    return code > 31 && code <= 0x10ffff && !(code >= 0xd800 && code < 0xe000) ? String.fromCodePoint(code) : " ";
  });

/** Where the tag ends that begins at `from`: a `>` in quotes doesn't count. */
export function endOf(html: string, from: number): number {
  let quote = "";
  for (let at = from; at < html.length; at++) {
    const letter = html[at] as string;
    if (quote) quote = letter === quote ? "" : quote;
    else if (letter === ">") return at;
    else if ((letter === '"' || letter === "'") && html[at - 1] === "=") quote = letter;
  }
  return -1;
}

const attribute = (tag: string, name: string): string => {
  const found = new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, "i").exec(tag);
  return decoded(found?.[1] ?? found?.[2] ?? found?.[3] ?? "", true).trim();
};

/**
 * `keepsLines`: the lines of what was written count, as in the markup of the program's own formatted messages. In HTML they don't. Where a link
 * leads stands behind its words, so that one sees what it is.
 */
export function textOf(html: string, { keepsLines = false } = {}): string {
  /** What is said so far, in pieces, and how it ends: a long message isn't put together anew for each word. */
  const said: string[] = [];
  let tail = "";
  /** Line breaks that are due before the next word. */
  let due = 0;
  let isSpaced = false;
  let isBroken = false;
  let link: { to: string; words: string } | null = null;
  const line = (count: number) => {
    due = Math.max(due, count);
    isSpaced = false;
  };
  const add = (words: string) => {
    said.push(words);
    tail = (tail + words).slice(-2);
    if (link) link.words += words;
  };
  const say = (words: string) => {
    if (!words) return;
    const ends = /\n*$/.exec(tail)?.[0].length ?? 0;
    if (tail && due > ends) add("\n".repeat(due - ends));
    else if (isSpaced && tail && !tail.endsWith("\n")) add(" ");
    due = 0;
    isSpaced = false;
    add(words);
  };
  const put = (raw: string) => {
    const words = decoded(raw);
    if (keepsLines) return say(words);
    const plain = words.replace(/[\s\u00a0]+/g, " ");
    if (/^ /.test(plain)) isSpaced = true;
    say(plain.trim());
    if (/. $/.test(plain)) isSpaced = true;
  };
  for (let at = 0; at < html.length; ) {
    const next = html.indexOf("<", at);
    if (next < 0) {
      put(html.slice(at));
      break;
    }
    put(html.slice(at, next));
    if (html.startsWith("<!--", next)) {
      const end = html.indexOf("-->", next + 4);
      at = end < 0 ? html.length : end + 3;
      continue;
    }
    const [, isEnd = "", tagName = ""] = /^<(\/?)([a-z][a-z\d]*|[!?])/i.exec(html.slice(next, next + 32)) ?? [];
    let end = tagName && !isBroken ? endOf(html, next) : -1;
    if (tagName && end < 0) {
      // A quote that never ends. From here on quotes count for nothing, or a long message would be read to its end at each tag.
      isBroken = true;
      end = html.indexOf(">", next);
      if (end < 0) {
        put(html.slice(next).replaceAll("<", "&lt;"));
        break;
      }
    }
    if (!tagName) {
      // No tag, only the sign.
      put("&lt;");
      at = next + 1;
      continue;
    }
    const name = tagName.toLowerCase();
    const tag = html.slice(next, end + 1);
    at = end + 1;
    if (silent.has(name)) {
      if (isEnd || /\/>$/.test(tag)) continue;
      const close = new RegExp(`</${name}\\s*>`, "gi");
      close.lastIndex = at;
      at = close.exec(html) ? close.lastIndex : html.length;
    } else if (name === "br") {
      const before = due;
      line(0);
      due = Math.min(before + 1, 2);
    } else if (name === "img") {
      const alt = attribute(tag, "alt");
      if (alt) say(`[${alt}]`);
    } else if (name === "a") {
      if (isEnd && link) {
        const words = link.words.trim();
        if (/^(?:https?|mailto|tel):/i.test(link.to) && !link.to.toLowerCase().includes(words.toLowerCase() || "\n"))
          say(` (${link.to})`);
        link = null;
      } else if (!isEnd) {
        link = { to: attribute(tag, "href"), words: "" };
      }
    } else if (name === "td" || name === "th") {
      if (isEnd) isSpaced = true;
    } else if (blocks.has(name)) {
      line(apart.has(name) ? 2 : 1);
      if (name === "li" && !isEnd) say("- ");
    }
  }
  return said
    .join("")
    .replace(/[ \t]+\n/g, "\n")
    .trim();
}

/** A plain text may have a `<` too, as in "Ines <ines@example.com>". */
export const looksLikeHtml = (text: string): boolean =>
  /<(?:!doctype|html|head|body|div|p|br|table|span|a|font|b|i|strong|em|ul|ol|h[1-6])(?:\s[^<>]*)?\/?>/i.test(text);

/** What one reads of a message, and whether it was formatted. */
export function readable({
  BodyText = "",
  HtmlType = "Regular",
}: {
  BodyText?: string | undefined;
  HtmlType?: "Regular" | "Html" | "RawHtml" | undefined;
}): { text: string; isFormatted: boolean } {
  if (HtmlType === "Html")
    return {
      text: textOf(BodyText, { keepsLines: true }).replace(/\[\[img:([^\]]*)\]\]/gi, "[$1]"),
      isFormatted: true,
    };
  if (HtmlType === "RawHtml" || looksLikeHtml(BodyText)) return { text: textOf(BodyText), isFormatted: true };
  return { text: BodyText.replace(/\r\n?/g, "\n"), isFormatted: false };
}
