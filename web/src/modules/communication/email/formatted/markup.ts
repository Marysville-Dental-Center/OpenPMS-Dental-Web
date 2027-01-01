// SPDX-License-Identifier: AGPL-3.0-or-later
// The markup of a formatted message as a tree of plain objects. It is read here, letter by letter, and no reader of the browser ever gets it:
// so nothing can hide in how a browser would put broken markup right. What the tree becomes is for build.ts to say.
import { blocks, decoded, endOf } from "../text";

export interface Tag {
  name: string;
  /** In small letters. The first of two with one name counts. */
  attributes: ReadonlyMap<string, string>;
  inside: Piece[];
}
export type Piece = string | Tag;
export interface Markup {
  styles: string[];
  body: Tag;
  /** It has more than is shown. */
  isCut: boolean;
}

/** What is between such a tag and its end is no markup, and none of it is for people. */
const silent = new Set(
  "script title noscript template svg math object iframe textarea select xmp noembed noframes audio video canvas applet".split(
    " ",
  ),
);
const empty = new Set(
  "area base basefont bgsound br col embed frame hr img input keygen link meta param source track wbr".split(" "),
);
/** Which open one ends where another begins, and what it must not reach across. */
const ends: Readonly<Record<string, { which: readonly string[]; until: readonly string[] }>> = {
  li: { which: ["li"], until: ["ul", "ol"] },
  dt: { which: ["dt", "dd"], until: ["dl"] },
  dd: { which: ["dt", "dd"], until: ["dl"] },
  td: { which: ["td", "th"], until: ["tr", "table"] },
  th: { which: ["td", "th"], until: ["tr", "table"] },
  tr: { which: ["tr"], until: ["table"] },
  tbody: { which: ["tbody", "thead", "tfoot"], until: ["table"] },
  thead: { which: ["tbody", "thead", "tfoot"], until: ["table"] },
  tfoot: { which: ["tbody", "thead", "tfoot"], until: ["table"] },
};
const cells = ["td", "th", "table"];
const ofTable = new Set(["table", "tbody", "thead", "tfoot", "tr", "td", "th"]);

const mostTags = 20_000;
const mostLevels = 200;

function attributesOf(tag: string, name: string): Map<string, string> {
  const all = new Map<string, string>();
  const inner = tag.slice(1 + name.length, -1);
  for (const [, key = "", double, single, bare] of inner.matchAll(
    /([^\s"'<>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>][^\s>]*)))?/g,
  )) {
    const small = key.toLowerCase();
    if (!all.has(small)) all.set(small, decoded(double ?? single ?? bare ?? "", true));
  }
  return all;
}

export function readMarkup(html: string): Markup {
  const body: Tag = { name: "body", attributes: new Map(), inside: [] };
  const styles: string[] = [];
  const open: Tag[] = [body];
  let count = 0;
  let isCut = false;
  let isBroken = false;
  const top = () => open[open.length - 1] as Tag;
  const close = (which: readonly string[], until: readonly string[]) => {
    for (let at = open.length - 1; at > 0; at--) {
      const { name } = open[at] as Tag;
      if (which.includes(name)) {
        open.length = at;
        return;
      }
      if (until.includes(name)) return;
    }
  };
  for (let at = 0; at < html.length; ) {
    const next = html.indexOf("<", at);
    const text = html.slice(at, next < 0 ? undefined : next);
    if (text) top().inside.push(decoded(text));
    if (next < 0) break;
    if (html.startsWith("<!--", next)) {
      const end = html.indexOf("-->", next + 4);
      at = end < 0 ? html.length : end + 3;
      continue;
    }
    const [, isEnd = "", said = ""] = /^<(\/?)([a-z][^\s/>]{0,30}|[!?])/i.exec(html.slice(next, next + 34)) ?? [];
    if (!said) {
      top().inside.push("<");
      at = next + 1;
      continue;
    }
    let end = isBroken ? -1 : endOf(html, next);
    if (end < 0) {
      // A quote that never ends. From here on quotes count for nothing, or a long message would be read to its end at each tag.
      isBroken = true;
      end = html.indexOf(">", next);
      if (end < 0) break;
    }
    at = end + 1;
    const name = said.toLowerCase();
    if (isEnd) {
      if (!empty.has(name)) close([name], ofTable.has(name) ? (name === "table" ? [] : ["table"]) : cells);
      continue;
    }
    const tag = html.slice(next, end + 1);
    if (name === "style" || silent.has(name)) {
      const from = at;
      const last = new RegExp(`</${name}\\s*>`, "gi");
      last.lastIndex = at;
      const found = last.exec(html);
      at = found ? last.lastIndex : html.length;
      if (name === "style") styles.push(html.slice(from, found?.index));
      continue;
    }
    if (name === "html" || name === "head" || name === "body") {
      if (name === "body") body.attributes = attributesOf(tag, name);
      continue;
    }
    if (name === "!" || name === "?") continue;
    if (++count > mostTags) {
      isCut = true;
      break;
    }
    if (blocks.has(name)) close(["p"], ["td", "th", "table", "div", "li", "blockquote"]);
    const rule = ends[name];
    if (rule) close(rule.which, rule.until);
    if (name === "tr" && top().name === "table") {
      const rows: Tag = { name: "tbody", attributes: new Map(), inside: [] };
      top().inside.push(rows);
      open.push(rows);
    }
    const one: Tag = { name, attributes: attributesOf(tag, said), inside: [] };
    top().inside.push(one);
    if (!empty.has(name) && open.length < mostLevels) open.push(one);
  }
  return { styles, body, isCut };
}
