// SPDX-License-Identifier: AGPL-3.0-or-later
// What is pasted into a label: its words, and of their look only bold, italic, underlined, paragraphs and lists. It is read tag by tag as data. No
// element is ever made of it, so nothing in it runs and nothing is fetched, and the page's own protection (Trusted Types) has nothing to forbid.
import { attributesIn, plain } from "../rich";
import { emptyParagraph, type Look, type Paragraph, plainLook, type Rich, type Run, tidy } from "./richText";

const blocks = /^(?:p|div|li|h[1-6]|blockquote|pre|tr|section|article|header|footer|ul|ol|table|dt|dd|body|html)$/;
const silent = /^(?:style|script|title|head|template|noscript|textarea|svg|math|iframe|object)$/;
const alone = /^(?:br|img|hr|input|meta|link|col|area|base|embed|source|track|wbr)$/;
/** A comment, a declaration, a tag, or the words up to the next of them. A "<" that begins none of them is a word. */
const token = /<!--[\s\S]*?(?:-->|$)|<[!?][^>]*>|<(\/?)([a-z][\w:-]*)((?:"[^"]*"|'[^']*'|[^"'>])*)>|[^<]+|</gi;

const words = (text: string): string =>
  plain(text.replace(/&nbsp;/gi, "\u00a0"))
    .replace(/[\t\r\n ]+/g, " ")
    .replaceAll("\u00a0", " ");

interface Inside {
  name: string;
  look: Look;
  list: { kind: "Disc" | "Decimal"; isFirst: boolean } | null;
}

export function pastedFrom(html: string, text: string): Rich {
  const fromWords = () =>
    text.split(/\r\n|\r|\n/).map((one) => ({ ...emptyParagraph, runs: one ? [{ ...plainLook, text: one }] : [] }));
  if (!html) return fromWords();
  const found: (Paragraph & { runs: Run[] })[] = [];
  let now = null as (typeof found)[number] | null;
  const line = (change: Partial<Paragraph> = {}) => {
    const next = { ...emptyParagraph, ...change, runs: [] };
    found.push(next);
    now = next;
    return next;
  };
  const inside: Inside[] = [{ name: "", look: plainLook, list: null }];
  const tokens = new RegExp(token);
  for (let next = tokens.exec(html); next; next = tokens.exec(html)) {
    const [all, isEnd, tag = "", given = ""] = next;
    const around = inside.at(-1) ?? { name: "", look: plainLook, list: null };
    const name = tag.toLowerCase();
    if (!name) {
      if (/^<[!?]/.test(all)) continue;
      const said = words(all);
      const hasBegun = (now?.runs.length ?? 0) > 0;
      if (said.trim() || hasBegun)
        (now ?? line()).runs.push({ ...around.look, text: hasBegun ? said : said.trimStart() });
      continue;
    }
    if (isEnd) {
      // One that was never closed ends with the one around it; one that was never opened is nothing.
      const at = inside.findLastIndex((one) => one.name === name);
      if (at > 0) inside.length = at;
      if (blocks.test(name)) now = null;
      continue;
    }
    if (silent.test(name)) {
      // Nothing in there counts but its end, whatever looks like a tag.
      const rest = html.slice(tokens.lastIndex);
      const end = new RegExp(`</${name}\\s*>`, "i").exec(rest);
      if (!given.trimEnd().endsWith("/"))
        tokens.lastIndex = end ? tokens.lastIndex + end.index + end[0].length : html.length;
      continue;
    }
    if (name === "br") (now ?? line()).runs.push({ ...around.look, text: "\n" });
    if (alone.test(name)) continue;
    const style = plain(attributesIn(given).get("style") ?? "").toLowerCase();
    const styled = (one: string) => new RegExp(`(?:^|;)\\s*${one}\\s*:\\s*([^;]+)`).exec(style)?.[1]?.trim();
    const weight = styled("font-weight");
    const slant = styled("font-style");
    const look: Look = {
      ...around.look,
      isBold: weight
        ? weight.startsWith("bold") || Number(weight) >= 600
        : around.look.isBold || /^(?:b|strong|h[1-6])$/.test(name),
      isItalic: slant ? slant !== "normal" : around.look.isItalic || /^(?:i|em)$/.test(name),
      isUnderlined:
        around.look.isUnderlined ||
        name === "u" ||
        /underline/.test(styled("text-decoration") ?? styled("text-decoration-line") ?? ""),
    };
    const list =
      name === "ul" || name === "ol"
        ? { kind: name === "ol" ? ("Decimal" as const) : ("Disc" as const), isFirst: true }
        : around.list;
    if (name === "li") {
      line({ list: list?.kind ?? "Disc", isFirst: list?.isFirst ?? true });
      if (list) list.isFirst = false;
    } else if (blocks.test(name) && !(around.name === "li" && now?.runs.length === 0)) now = null;
    inside.push({ name, look, list });
  }
  const full = found.flatMap((one) => {
    const last = one.runs.at(-1);
    // A line that only ends, as browsers write it, and the blank before the end of one.
    const runs = last?.text === "\n" ? one.runs.slice(0, -1) : one.runs;
    return [
      { ...one, runs: runs.map((run, at) => (at === runs.length - 1 ? { ...run, text: run.text.trimEnd() } : run)) },
    ];
  });
  return full.length > 0 ? tidy(full) : fromWords();
}
