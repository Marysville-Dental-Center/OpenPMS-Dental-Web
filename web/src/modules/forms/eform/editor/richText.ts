// SPDX-License-Identifier: AGPL-3.0-or-later
// The rich text of a label while somebody changes it. It is read strictly: what the page doesn't know is named, and such a label isn't changed here,
// as it would lose that. Attributes that the page doesn't offer (a font, a language) go along untouched. Written is the program's own form of text, as
// its editor writes it (EFormFields.SerializeFlowDocument).
import { attributesIn, bolds, isRich, plain, token, usual } from "../rich";

export interface Look {
  isBold: boolean;
  isItalic: boolean;
  isUnderlined: boolean;
  /** In the units of the program, in which 11.5 is 100 %. */
  size: number;
  /** As the program writes one, "#FFFF0000". `null`: the usual one. */
  color: string | null;
  back: string | null;
  /** Other attributes, as they stand in the text. */
  kept: string;
}
export interface Run extends Look {
  /** With "\n" for a new line in the same paragraph. */
  text: string;
}
export type Align = "Left" | "Center" | "Right" | "Justify";
export type ListKind = "Disc" | "Decimal";
export interface Paragraph {
  align: Align;
  indent: number;
  /** "25,0,0,0"; `null` where nothing is said, which the program draws with room around it. */
  margin: string | null;
  list: ListKind | null;
  /** The first paragraph of its list, and one that belongs to the entry before it. */
  isFirst: boolean;
  isMore: boolean;
  /** Attributes of its list that the page doesn't offer. */
  listKept: string;
  kept: string;
  runs: readonly Run[];
}
export type Rich = readonly Paragraph[];

export const plainLook: Look = {
  isBold: false,
  isItalic: false,
  isUnderlined: false,
  size: usual,
  color: null,
  back: null,
  kept: "",
};
export const emptyParagraph: Paragraph = {
  align: "Left",
  indent: 0,
  margin: "0,0,0,0",
  list: null,
  isFirst: false,
  isMore: false,
  listKept: "",
  kept: "",
  runs: [],
};
export const textOf = ({ runs }: Paragraph): string => runs.map(({ text }) => text).join("");

// ---- Reading ---------------------------------------------------------------------------------------------------------------------------

const aligns: readonly string[] = ["Left", "Center", "Right", "Justify"];
const lookNames = ["FontWeight", "FontStyle", "FontSize", "TextDecorations", "Foreground", "Background"];
const decoration = ["Run.TextDecorations", "TextDecorationCollection", "TextDecoration"];
const inlines = ["Run", "Span", "Bold", "Italic", "Underline"];

/** `unknown`: what the page can't show, in the names of the text. Then there is nothing to change. */
export function richOf(label: string): { rich: Rich; unknown: readonly string[] } {
  if (!isRich(label))
    return {
      rich: label.split(/\r\n|\r|\n/).map((text) => ({
        ...emptyParagraph,
        runs: text ? [{ ...plainLook, text }] : [],
      })),
      unknown: [],
    };
  const unknown = new Set<string>();
  const rich = read(label.trim(), unknown);
  if (!rich) unknown.add("a text that isn't whole");
  return { rich: unknown.size > 0 || !rich ? [] : rich, unknown: [...unknown] };
}

function read(label: string, unknown: Set<string>): Rich | null {
  interface Inside {
    name: string;
    look: Look;
    keepsSpaces: boolean;
  }
  const inside: Inside[] = [{ name: "", look: plainLook, keepsSpaces: false }];
  const found: (Paragraph & { runs: Run[] })[] = [];
  let now = null as (typeof found)[number] | null;
  let list = null as { kind: ListKind; kept: string; isFirst: boolean; isNew: boolean } | null;
  let at = 0;
  while (at < label.length) {
    token.lastIndex = at;
    const one = token.exec(label);
    if (!one) return null;
    at += one[0].length;
    const [, isEnd, name = "", given = "", isAlone, words] = one;
    const around = inside.at(-1);
    if (!around) return null;
    if (words !== undefined) {
      if (!now) {
        if (words.trim()) return null;
        continue;
      }
      const all = around.keepsSpaces ? plain(words) : plain(words).replace(/\s+/g, " ");
      const text = around.keepsSpaces || now.runs.length > 0 ? all : all.replace(/^ /, "");
      if (text && !decoration.includes(around.name)) now.runs.push({ ...around.look, text });
      continue;
    }
    if (!name) continue;
    if (isEnd) {
      if (inside.length < 2 || around.name !== name) return null;
      inside.pop();
      if (name === "Paragraph") now = null;
      if (name === "List") list = null;
      continue;
    }
    const attributes = attributesIn(given);
    const look =
      inlines.includes(name) || name === "Paragraph" ? lookIn(name, attributes, around.look, unknown) : around.look;
    const next: Inside = {
      name,
      look: name === "Paragraph" ? { ...look, kept: "" } : look,
      keepsSpaces: around.keepsSpaces || attributes.get("xml:space") === "preserve",
    };
    if (name === "Paragraph") {
      if (now) return null;
      now = { ...paragraphIn(attributes, unknown), runs: [] };
      if (list) {
        now = { ...now, list: list.kind, listKept: list.kept, isFirst: list.isFirst, isMore: !list.isNew };
        list = { ...list, isFirst: false, isNew: false };
      }
      found.push(now);
      if (isAlone) now = null;
    } else if (name === "List") {
      const style = attributes.get("MarkerStyle") ?? "Disc";
      if (list) unknown.add("a list within a list");
      if (style !== "Disc" && style !== "Decimal") unknown.add(`a list with ${style}`);
      attributes.delete("MarkerStyle");
      if (!isAlone)
        list = {
          kind: style === "Decimal" ? "Decimal" : "Disc",
          kept: written(attributes),
          isFirst: true,
          isNew: true,
        };
    } else if (name === "ListItem") {
      if (!list) return null;
      for (const other of attributes.keys()) unknown.add(`${other} of a list entry`);
      list = { ...list, isNew: true };
    } else if (name === "LineBreak") {
      if (now) now.runs.push({ ...around.look, text: "\n" });
    } else if (name === "TextDecoration") {
      if ((attributes.get("Location") ?? "Underline") !== "Underline") unknown.add("a line through or above the text");
      const owner = inside.findLast((each) => !decoration.includes(each.name));
      if (owner) owner.look = { ...owner.look, isUnderlined: true };
    } else if (name === "Run" && attributes.get("Text")) {
      if (now) now.runs.push({ ...next.look, text: plain(attributes.get("Text") ?? "") });
    } else if (!inlines.includes(name) && name !== "FlowDocument" && !decoration.includes(name)) unknown.add(name);
    if (!isAlone) inside.push(next);
  }
  return inside.length === 1 ? tidy(found) : null;
}

const written = (attributes: ReadonlyMap<string, string>): string =>
  [...attributes].map(([name, value]) => ` ${name}="${value.replaceAll('"', "&quot;")}"`).join("");

function lookIn(name: string, attributes: ReadonlyMap<string, string>, around: Look, unknown: Set<string>): Look {
  const weight = attributes.get("FontWeight");
  const style = attributes.get("FontStyle");
  const size = attributes.get("FontSize");
  const lines = attributes.get("TextDecorations");
  if (size !== undefined && !(Number(size) > 0)) unknown.add(`a size of ${size}`);
  if (lines && lines !== "Underline" && lines !== "None") unknown.add("a line through or above the text");
  const others = new Map(
    [...attributes].filter(([one]) => !lookNames.includes(one) && one !== "xml:space" && one !== "Text"),
  );
  const color = attributes.get("Foreground");
  const back = attributes.get("Background");
  return {
    isBold: name === "Bold" || (weight === undefined ? around.isBold : bolds.has(weight)),
    isItalic: name === "Italic" || (style === undefined ? around.isItalic : style !== "Normal"),
    isUnderlined: name === "Underline" || (lines === undefined ? around.isUnderlined : lines === "Underline"),
    size: size === undefined ? around.size : Number(size),
    color: color === undefined ? around.color : color,
    back: back === undefined ? around.back : back,
    kept: name === "Paragraph" ? "" : around.kept + written(others),
  };
}
function paragraphIn(attributes: Map<string, string>, unknown: Set<string>): Omit<Paragraph, "runs"> {
  const take = (name: string) => {
    const value = attributes.get(name);
    attributes.delete(name);
    return value;
  };
  const align = take("TextAlignment") ?? "Left";
  const indent = Number(take("TextIndent") ?? 0);
  const margin = take("Margin") ?? null;
  for (const name of [...lookNames, "xml:space"]) attributes.delete(name);
  if (!aligns.includes(align)) unknown.add(`a paragraph with ${align}`);
  if (!Number.isFinite(indent)) unknown.add("an indent that is no number");
  const { runs: _, ...begun } = emptyParagraph;
  return { ...begun, align: align as Align, indent, margin, kept: written(attributes) };
}

// ---- Writing ---------------------------------------------------------------------------------------------------------------------------

const safe = (text: string): string => text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
const underline = '<Run.TextDecorations><TextDecoration Location="Underline" /></Run.TextDecorations>';

function runText(run: Run): string {
  const attributes = [
    run.isBold && 'FontWeight="Bold"',
    run.isItalic && 'FontStyle="Italic"',
    run.size !== usual && `FontSize="${run.size}"`,
    run.color && `Foreground="${run.color}"`,
    run.back && `Background="${run.back}"`,
  ].filter(Boolean);
  return run.text
    .split("\n")
    .map((text) => {
      if (!text) return "";
      const hasSpaces = /^\s|\s$|\s\s/.test(text);
      const all = [...attributes, hasSpaces && 'xml:space="preserve"'].filter(Boolean).join(" ");
      return `<Run${all && ` ${all}`}${run.kept}>${run.isUnderlined ? underline : ""}${safe(text)}</Run>`;
    })
    .join("<LineBreak />");
}
function paragraphText({ align, indent, margin, kept, runs }: Paragraph): string {
  const attributes = [
    indent !== 0 && ` TextIndent="${indent}"`,
    margin !== null && ` Margin="${margin}"`,
    align !== "Left" && ` TextAlignment="${align}"`,
  ].filter(Boolean);
  return `<Paragraph${attributes.join("")}${kept}>${runs.map(runText).join("")}</Paragraph>`;
}
/** Nothing at all for a text without words. */
export function labelOf(rich: Rich): string {
  if (!hasWords(rich)) return "";
  let text = "";
  let open: Paragraph | null = null;
  for (const one of rich) {
    const goesOn: boolean = open !== null && one.list === open.list && one.listKept === open.listKept && !one.isFirst;
    if (open && !goesOn) text += "</ListItem></List>";
    if (!one.list) open = null;
    else {
      if (!goesOn) text += `<List MarkerStyle="${one.list}"${one.listKept}><ListItem>`;
      else if (!one.isMore) text += "</ListItem><ListItem>";
      open = one;
    }
    text += paragraphText(one);
  }
  return `<FlowDocument>${text}${open ? "</ListItem></List>" : ""}</FlowDocument>`;
}
export const hasWords = (rich: Rich): boolean => rich.some((one) => textOf(one).trim() !== "");

// ---- Changing --------------------------------------------------------------------------------------------------------------------------

/** A place between two letters. */
export interface Place {
  paragraph: number;
  at: number;
}
export interface Range {
  from: Place;
  to: Place;
}
export const isBefore = (one: Place, other: Place): boolean =>
  one.paragraph < other.paragraph || (one.paragraph === other.paragraph && one.at < other.at);
export const isEmpty = ({ from, to }: Range): boolean => from.paragraph === to.paragraph && from.at === to.at;

const sameLook = (one: Look, other: Look): boolean =>
  (Object.keys(plainLook) as (keyof Look)[]).every((name) => one[name] === other[name]);
const lookOf = ({ text: _, ...look }: Run): Look => look;
/** The letters from one place to another. */
function cut(runs: readonly Run[], from: number, to: number): Run[] {
  let begins = 0;
  return runs.flatMap((run) => {
    const start = begins;
    begins += run.text.length;
    const text = run.text.slice(Math.max(0, from - start), Math.max(0, to - start));
    return text ? [{ ...run, text }] : [];
  });
}
const wholeWord = /\[\w+\]/g;
/** A word in brackets is filled in only when it has one look: that of its first sign counts for all of it. */
function withWholeWords(runs: readonly Run[]): readonly Run[] {
  if (runs.length < 2) return runs;
  const text = runs.map((one) => one.text).join("");
  let next: readonly Run[] = runs;
  for (const { index, 0: word } of text.matchAll(wholeWord)) {
    const inside = cut(next, index, index + word.length);
    const [first] = inside;
    if (!first || inside.length < 2) continue;
    next = [...cut(next, 0, index), { ...first, text: word }, ...cut(next, index + word.length, text.length)];
  }
  return next;
}
/** Neighbors that look alike are one, and nothing stands there without a letter. */
export function tidy(rich: Rich): Rich {
  return rich.map((paragraph) => {
    const runs: Run[] = [];
    for (const run of withWholeWords(paragraph.runs)) {
      const last = runs.at(-1);
      if (last && sameLook(last, run)) runs[runs.length - 1] = { ...last, text: last.text + run.text };
      else if (run.text) runs.push(run);
    }
    return { ...paragraph, runs };
  });
}

/** With which look one types on here: that of the letter before, or of the first one. */
export function lookAt(rich: Rich, { paragraph, at }: Place): Look {
  const runs = rich[paragraph]?.runs ?? [];
  const [before] = at > 0 ? cut(runs, at - 1, at) : cut(runs, 0, 1);
  return before ? lookOf(before) : plainLook;
}
/** The look of what is chosen: of several the first. */
export const lookOfChosen = (rich: Rich, range: Range): Look => {
  if (isEmpty(range)) return lookAt(rich, range.from);
  const { paragraph, at } = range.from;
  const [first] = cut(rich[paragraph]?.runs ?? [], at, Number.POSITIVE_INFINITY);
  return first ? lookOf(first) : lookAt(rich, range.from);
};

export function withLook(rich: Rich, { from, to }: Range, change: Partial<Look>): Rich {
  return tidy(
    rich.map((paragraph, index) => {
      if (index < from.paragraph || index > to.paragraph) return paragraph;
      const length = textOf(paragraph).length;
      let begins = index === from.paragraph ? from.at : 0;
      let ends = index === to.paragraph ? to.at : length;
      // All of a word in brackets, or nothing of it.
      for (const { index: start, 0: word } of textOf(paragraph).matchAll(wholeWord))
        if (start < ends && start + word.length > begins && ends > begins) {
          begins = Math.min(begins, start);
          ends = Math.max(ends, start + word.length);
        }
      const inside = cut(paragraph.runs, begins, ends).map((run) => ({ ...run, ...change }));
      return {
        ...paragraph,
        runs: [...cut(paragraph.runs, 0, begins), ...inside, ...cut(paragraph.runs, ends, length)],
      };
    }),
  );
}
export const withParagraphs = (rich: Rich, { from, to }: Range, change: Partial<Paragraph>): Rich =>
  rich.map((one, index) => (index < from.paragraph || index > to.paragraph ? one : { ...one, ...change }));

/** Dots or numbers before these paragraphs, or none when all have them already. */
export function withList(rich: Rich, range: Range, list: ListKind): Rich {
  const { from, to } = range;
  const chosen = rich.slice(from.paragraph, to.paragraph + 1);
  const next = chosen.every((one) => one.list === list) ? null : list;
  const before = rich[from.paragraph - 1];
  return rich.map((one, index) => {
    // What came after a list that was divided begins one of its own.
    if (index === to.paragraph + 1 && one.list && !one.isFirst) return { ...one, isFirst: true, isMore: false };
    if (index < from.paragraph || index > to.paragraph) return one;
    const isFirst = next !== null && index === from.paragraph && before?.list !== next;
    return { ...one, list: next, isFirst, isMore: false, listKept: next ? one.listKept : "" };
  });
}

/** These paragraphs in the place of what stands there. The first goes on where it stands, and what came behind goes on after the last. */
export function replaced(rich: Rich, { from, to }: Range, paragraphs: Rich): { rich: Rich; at: Place } {
  const first = rich[from.paragraph] ?? emptyParagraph;
  const last = rich[to.paragraph] ?? first;
  const head = cut(first.runs, 0, from.at);
  const tail = cut(last.runs, to.at, Number.POSITIVE_INFINITY);
  const [begin = emptyParagraph, ...others] = paragraphs;
  const end = others.at(-1);
  const put = end
    ? [
        {
          ...(head.length === 0 && !textOf(first) ? { ...begin, isFirst: begin.isFirst } : first),
          runs: [...head, ...begin.runs],
        },
        ...others.slice(0, -1),
        { ...end, runs: [...end.runs, ...tail] },
      ]
    : [{ ...first, runs: [...head, ...begin.runs, ...tail] }];
  const at = end
    ? { paragraph: from.paragraph + others.length, at: textOf(end).length }
    : { paragraph: from.paragraph, at: from.at + textOf(begin).length };
  return { rich: tidy([...rich.slice(0, from.paragraph), ...put, ...rich.slice(to.paragraph + 1)]), at };
}
export const typed = (rich: Rich, range: Range, text: string, look = lookAt(rich, range.from)) =>
  replaced(rich, range, [{ ...emptyParagraph, runs: text ? [{ ...look, text }] : [] }]);

/** Enter: the next paragraph is as this one. In an entry of a list that is still empty it ends the list. */
export function divided(rich: Rich, range: Range): { rich: Rich; at: Place } {
  const now = rich[range.from.paragraph] ?? emptyParagraph;
  if (isEmpty(range) && now.list && textOf(now) === "")
    return { rich: withList(rich, range, now.list), at: range.from };
  const next = { ...now, isFirst: false, isMore: false, runs: [] };
  return replaced(rich, range, [emptyParagraph, next]);
}

const between = "\u2029";
export const allText = (rich: Rich): string => rich.map(textOf).join(between);
const placeIn = (text: string, at: number): Place => {
  const before = text.slice(0, at).split(between);
  return { paragraph: before.length - 1, at: before.at(-1)?.length ?? 0 };
};
/**
 * The browser has changed the words itself (typed, deleted, mended by the spelling help, put together from several keys): the same change in the text
 * that is kept. Looked for is the one piece that differs.
 */
export function withWords(rich: Rich, words: readonly string[], look?: Look): Rich {
  const [was, now] = [allText(rich), words.join(between)];
  if (was === now) return rich;
  let begins = 0;
  while (begins < was.length && begins < now.length && was[begins] === now[begins]) begins += 1;
  let ends = 0;
  while (ends < was.length - begins && ends < now.length - begins && was.at(-1 - ends) === now.at(-1 - ends)) ends += 1;
  const range = { from: placeIn(was, begins), to: placeIn(was, was.length - ends) };
  const own = look ?? lookAt(rich, range.from);
  const first = rich[range.from.paragraph] ?? emptyParagraph;
  const put = now
    .slice(begins, now.length - ends)
    .split(between)
    .map((text) => ({ ...first, isFirst: false, isMore: false, runs: text ? [{ ...own, text }] : [] }));
  return replaced(rich, range, put).rich;
}

// ---- Colors and sizes ------------------------------------------------------------------------------------------------------------------

export const programColor = (color: string): string => `#FF${color.replace("#", "").toUpperCase()}`;
export const percentOf = (size: number): number => Math.round((size / usual) * 100);
export const sizeOf = (percent: number): number => Math.round(percent * usual * 10) / 1000;
/** The first number of a margin: how far the paragraph stands in. */
export const leftOf = ({ margin }: Paragraph): number => Number(margin?.split(",")[0]) || 0;
export const marginOf = (left: number): string => `${left},0,0,0`;
