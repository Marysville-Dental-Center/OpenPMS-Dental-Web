// SPDX-License-Identifier: AGPL-3.0-or-later
// The XML of a Word file as a small tree, which is written again letter by letter as it was but for what was changed. No document type and no
// entities of its own: nothing in it can grow or point elsewhere.
import { NotTaken } from "./zip";

export interface Element {
  name: string;
  /** As they stand in the file, with the space before each. */
  attributes: string;
  children: Node[];
  parent: Element | null;
}
/** A text stands as in the file, with `&amp;`. What is neither, such as a remark, is one too and never read. */
export type Node = Element | { raw: string; isText: boolean };
export interface Document {
  /** `<?xml … ?>` and what else stands before the first element. */
  before: string;
  root: Element;
}

const broken = "The template can't be read: it isn't whole.";
const deepest = 400;
const most = 400_000;

export const isElement = (node: Node): node is Element => "name" in node;

/** What is in quotes may have a `>`, so the end of a tag is looked for beside it. */
const tag = /<(\/?)([A-Za-z_][\w.:-]*)((?:\s+[A-Za-z_][\w.:-]*\s*=\s*(?:"[^"<]*"|'[^'<]*'))*)\s*(\/?)>/y;
const other = /<!--[\s\S]*?-->|<\?[\s\S]*?\?>|<!\[CDATA\[[\s\S]*?\]\]>/y;

export function read(text: string): Document {
  if (/<!DOCTYPE|<!ENTITY/i.test(text)) throw new NotTaken("The template has a part that a Word file doesn't have.");
  const top: Element = { name: "", attributes: "", children: [], parent: null };
  let now = top;
  let before = "";
  let depth = 0;
  let count = 0;
  let at = text.charCodeAt(0) === 0xfeff ? 1 : 0;
  while (at < text.length) {
    if (text[at] !== "<") {
      const next = text.indexOf("<", at);
      const raw = text.slice(at, next < 0 ? text.length : next);
      if (now !== top) now.children.push({ raw, isText: true });
      else if (raw.trim()) throw new NotTaken(broken);
      else if (top.children.length === 0) before += raw;
      at += raw.length;
      continue;
    }
    other.lastIndex = at;
    const [beside] = other.exec(text) ?? [];
    if (beside !== undefined) {
      if (now !== top) now.children.push({ raw: beside, isText: false });
      else if (top.children.length === 0) before += beside;
      at += beside.length;
      continue;
    }
    tag.lastIndex = at;
    const found = tag.exec(text);
    if (!found) throw new NotTaken(broken);
    const [all, isEnd, name = "", attributes = "", isAlone] = found;
    at += all.length;
    if (isEnd) {
      if (now === top || now.name !== name || attributes) throw new NotTaken(broken);
      now = now.parent ?? top;
      depth -= 1;
      continue;
    }
    if (++count > most || depth > deepest) throw new NotTaken("The template is too large.");
    if (now === top && top.children.length > 0) throw new NotTaken(broken);
    const element: Element = { name, attributes, children: [], parent: now };
    now.children.push(element);
    if (isAlone) continue;
    now = element;
    depth += 1;
  }
  const [root] = top.children;
  if (now !== top || !root || !isElement(root)) throw new NotTaken(broken);
  root.parent = null;
  return { before, root };
}

export function write({ before, root }: Document): string {
  const pieces: string[] = [before];
  const put = (node: Node) => {
    if (!isElement(node)) pieces.push(node.raw);
    else if (node.children.length === 0) pieces.push(`<${node.name}${node.attributes}/>`);
    else {
      pieces.push(`<${node.name}${node.attributes}>`);
      for (const child of node.children) put(child);
      pieces.push(`</${node.name}>`);
    }
  };
  put(root);
  return pieces.join("");
}

const named: Readonly<Record<string, string>> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
export const plain = (raw: string): string =>
  raw.replace(/&(?:#x([0-9a-f]{1,6})|#(\d{1,7})|(\w+));/gi, (all, hex, number, name) => {
    if (name) return named[name] ?? all;
    const code = hex ? Number.parseInt(hex, 16) : Number(number);
    return code > 0 && code <= 0x10ffff && !(code >= 0xd800 && code <= 0xdfff) ? String.fromCodePoint(code) : "";
  });
/** What XML can't have at all, such as a bell, is left out. */
export const escaped = (text: string): string =>
  text
    // biome-ignore lint/suspicious/noControlCharactersInRegex: just those are meant
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");

/** By its own name, whatever stands before the colon. */
export const hasName = (element: Element, name: string): boolean =>
  element.name === name || element.name.endsWith(`:${name}`);
export const isNamed = (node: Node, name: string): node is Element => isElement(node) && hasName(node, name);
export function attributeOf({ attributes }: Element, name: string): string | undefined {
  const found = new RegExp(`\\s(?:[\\w.-]+:)?${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`).exec(attributes);
  return found ? plain(found[1] ?? found[2] ?? "") : undefined;
}
/** All below it, in the order of the document. */
export function* within(element: Element): Generator<Element> {
  for (const child of element.children)
    if (isElement(child)) {
      yield child;
      yield* within(child);
    }
}
export const allNamed = (element: Element, name: string): Element[] =>
  [...within(element)].filter((one) => isNamed(one, name));
export const textIn = (element: Element): string =>
  element.children.map((child) => (isElement(child) ? textIn(child) : child.isText ? plain(child.raw) : "")).join("");

/** Puts others in the place of one. */
export function exchange(element: Element, others: readonly Element[]): void {
  const { parent } = element;
  const at = parent?.children.indexOf(element) ?? -1;
  if (!parent || at < 0) return;
  for (const one of others) one.parent = parent;
  parent.children.splice(at, 1, ...others);
}
