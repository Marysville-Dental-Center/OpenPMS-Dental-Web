// SPDX-License-Identifier: AGPL-3.0-or-later
// A label of an eForm is rich text: a FlowDocument, as the Windows app's editor writes it. It is read as data, tag by tag, into what the page draws
// itself; nothing of it gets into the page as markup. One that can't be read shows as its plain text, so that no form is without its words.

export interface Piece {
  text: string;
  isBold: boolean;
  isItalic: boolean;
  isUnderlined: boolean;
  /** Against the usual size, which is 1. */
  size: number;
  /** As a page has them, and only where the text has one of its own. */
  color?: string;
  back?: string;
}
export interface Block {
  align: "left" | "center" | "right" | "justify";
  /** Of the first line, and of all of it, against the size of a letter. */
  indent: number;
  left: number;
  /** Of an entry of a list: "•" or "2." */
  marker?: string;
  pieces: readonly Piece[];
}

/** What counts as 100 % in such a text. */
export const usual = 11.5;
export const bolds = new Set([
  "SemiBold",
  "DemiBold",
  "Bold",
  "ExtraBold",
  "UltraBold",
  "Black",
  "Heavy",
  "ExtraBlack",
]);
const aligns: Readonly<Record<string, Block["align"]>> = { Center: "center", Right: "right", Justify: "justify" };
const known: Readonly<Record<string, string>> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };

export const plain = (text: string): string =>
  text.replace(/&(?:#x([\da-f]{1,6})|#(\d{1,7})|(\w+));/gi, (all, hex, number, name) => {
    if (name) return known[name] ?? all;
    const code = hex ? Number.parseInt(hex, 16) : Number(number);
    return code > 0 && code <= 0x10ffff && !(code >= 0xd800 && code <= 0xdfff) ? String.fromCodePoint(code) : "";
  });

/** As they stand in the text, with the signs of its markup. */
export const attributesIn = (given: string): Map<string, string> =>
  new Map(
    [...given.matchAll(/([\w.:]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)].map(([, name = "", double, single]) => [
      name,
      double ?? single ?? "",
    ]),
  );

export const isRich = (label: string): boolean => label.trimStart().startsWith("<FlowDocument");

const simple = (text: string): Piece => ({ text, isBold: false, isItalic: false, isUnderlined: false, size: 1 });
const asBlocks = (text: string): Block[] =>
  text.split(/\r\n|\r|\n/).map((line) => ({ align: "left", indent: 0, left: 0, pieces: line ? [simple(line)] : [] }));
/** The words alone, a line for each paragraph. */
const wordsOf = (label: string): string =>
  plain(label.replace(/<\/Paragraph>|<LineBreak\s*\/>/g, "\n").replace(/<[^>]*>/g, "")).replace(/\n+$/, "");

/** "#FFFF0000" of the program as a page has it, and a name, which both write alike. */
export const cssColor = (color: string | null | undefined): string | undefined => {
  const [, alpha = "", digits = ""] = /^#([\da-f]{2})?([\da-f]{6})$/i.exec(color ?? "") ?? [];
  if (digits) return `#${digits}${alpha}`.toLowerCase();
  return color && /^[a-z]+$/i.test(color) ? color.toLowerCase() : undefined;
};
/** Black is the usual one, and so it is the page's, which can be dark. On a color of its own it stays black. */
function colorsIn(fore: string | undefined, behind: string | undefined, around: Pick<Piece, "color" | "back">) {
  const back = behind === undefined ? around.back : cssColor(behind);
  const own = fore === undefined ? around.color : cssColor(fore);
  const color = own && !/^(?:#000000(?:ff)?|black)$/.test(own) ? own : back && "#000000";
  return { ...(color && { color }), ...(back && { back }) };
}

interface Look extends Omit<Piece, "text"> {
  name: string;
  keepsSpaces: boolean;
}
const start: Look = { name: "", isBold: false, isItalic: false, isUnderlined: false, size: 1, keepsSpaces: false };
export const token =
  /<(\/?)([A-Za-z][\w.]*)((?:\s+[\w.:]+\s*=\s*(?:"[^"<]*"|'[^'<]*'))*)\s*(\/?)>|([^<]+)|<!--[\s\S]*?-->/y;
/** A piece of text in the look that it stands in. */
const piece = (text: string, { name: _, keepsSpaces: __, ...look }: Look): Piece => ({ text, ...look });

export function blocksOf(label: string): readonly Block[] {
  if (!label.trim()) return [];
  if (!isRich(label)) return asBlocks(label);
  return read(label.trim()) ?? asBlocks(wordsOf(label));
}

/** `null`: it isn't whole. */
function read(text: string): Block[] | null {
  const blocks: (Omit<Block, "pieces"> & { pieces: Piece[] })[] = [];
  const looks: Look[] = [{ ...start }];
  const lists: { isNumbered: boolean; count: number; isNew: boolean }[] = [];
  let now: (typeof blocks)[number] | null = null;
  let at = 0;
  while (at < text.length) {
    token.lastIndex = at;
    const found = token.exec(text);
    if (!found) return null;
    at += found[0].length;
    const [, isEnd, name = "", attributes = "", isAlone, words] = found;
    const look = looks.at(-1) ?? start;
    if (words !== undefined) {
      // Between two paragraphs there are only line ends of the file.
      if (!now && words.trim()) return null;
      const shown = look.keepsSpaces ? plain(words) : plain(words).replace(/\s+/g, " ");
      if (now && (shown.trim() || look.keepsSpaces || now.pieces.length > 0)) now.pieces.push(piece(shown, look));
      continue;
    }
    if (!name) continue;
    if (isEnd) {
      if (looks.length < 2 || look.name !== name) return null;
      looks.pop();
      if (name === "Paragraph") now = null;
      if (name === "List") lists.pop();
      continue;
    }
    const given = (one: string): string | undefined => {
      const [, double, single] = new RegExp(`(?:^|\\s)${one}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`).exec(attributes) ?? [];
      return double ?? single;
    };
    const weight = given("FontWeight");
    const style = given("FontStyle");
    const size = Number(given("FontSize"));
    const decorations = given("TextDecorations");
    const next: Look = {
      name,
      isBold: name === "Bold" || (weight === undefined ? look.isBold : bolds.has(weight)),
      isItalic: name === "Italic" || (style === undefined ? look.isItalic : style !== "Normal"),
      isUnderlined:
        name === "Underline" || (decorations === undefined ? look.isUnderlined : decorations.includes("Underline")),
      size: size > 0 ? Math.min(3, Math.max(0.5, size / usual)) : look.size,
      keepsSpaces: look.keepsSpaces || given("xml:space") === "preserve",
      ...colorsIn(given("Foreground"), given("Background"), look),
    };
    const list = lists.at(-1);
    if (name === "Paragraph") {
      now = {
        align: aligns[given("TextAlignment") ?? ""] ?? "left",
        indent: (Number(given("TextIndent")) || 0) / usual,
        left: (Number(given("Margin")?.split(",")[0]) || 0) / usual,
        ...(list?.isNew && { marker: list.isNumbered ? `${list.count}.` : "•" }),
        pieces: [],
      };
      if (list) list.isNew = false;
      blocks.push(now);
      if (isAlone) now = null;
    } else if (name === "List") {
      if (!isAlone) lists.push({ isNumbered: given("MarkerStyle") === "Decimal", count: 0, isNew: false });
    } else if (name === "ListItem" && list) {
      list.count += 1;
      list.isNew = true;
    } else if (name === "LineBreak") now?.pieces.push(piece("\n", look));
    else if (name === "TextDecoration") {
      // The long way in which the editor writes an underlined word: it stands in the run, before its text.
      const owner = looks.findLast((one) => !one.name.includes("."));
      if (owner) owner.isUnderlined = true;
    } else if (name === "Run" && given("Text") !== undefined) now?.pieces.push(piece(plain(given("Text") ?? ""), next));
    if (!isAlone) looks.push(next);
  }
  return looks.length === 1 ? blocks : null;
}

/** What a text can have beside words. The page shows none of it. */
const notWords = /<(?:Image|InlineUIContainer|BlockUIContainer|Figure|Floater|Table)[\s/>]/;
/** Whether a text has more than its words: a picture, a table. */
export const hasMore = (label: string): boolean => isRich(label) && notWords.test(label);

/** For a line that only names the field: a fault, a heading for those who hear the page. */
export const textOfLabel = (label: string): string =>
  blocksOf(label)
    .map(({ pieces }) => pieces.map(({ text }) => text).join(""))
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();
