// SPDX-License-Identifier: AGPL-3.0-or-later
// A filled layout on its pages: what grows with its text and moves what is below, where a text goes on on the next page, and where each line
// stands. As crates/paper/src/sheet.rs does it for the web server's PDFs, step for step; crates/paper/tests/cases.json holds both together. The
// editor, the page that fills a sheet and the browser's print have all this from here, and no rule of their own.

import { type Align, type Font, isKnown, Letters, type Piece, paperInch, screenInch } from "./letters";
import { isApart, isLimited, makeRoom } from "./prescription";

/** `FillDown`: it gets as high as its text and moves nothing, as the word in an empty place of a sheet for several prescriptions. */
export type Growth = "None" | "DownLocal" | "DownGlobal" | "FillDown";

/** A text whose end is never missing without a word (`wholeOf` in whole.ts). */
export interface Whole {
  /** What it is, for the person who prints: "Directions (Sig)". */
  name: string;
  /** Where it has no room it is set smaller, down to so many points, if it has room then. `null`: it keeps its size. */
  smallest: number | null;
  /** Without room there is no paper. Otherwise somebody is asked whether it may be cut. */
  refuses: boolean;
  /**
   * `Address`: a name or an address. Where one that grows leaves others no room on a paper that is always one page, all of these get smaller together. On a
   * prescription it only takes the room that is free. `Fixed`: words of the layout. `Filled` by the program, `Typed` or chosen by somebody.
   */
  is?: "Address" | "Fixed" | "Filled" | "Typed";
  /** On a sheet for several prescriptions: the number of its place, from 1 on, and whether it is the drug, or the word in an unused place. */
  part?: { place: number; isDrug: boolean } | undefined;
  /** Half of the tails of its last line's letters have to be there. Otherwise its feet are enough, as everybody can read that. */
  tails: boolean;
  /** What stands there instead where it has no room, the first of these that has: of a name, so that the last name is never what is missing. */
  shorter?: readonly string[];
  /** Without room for the shortest of these there is no paper either. Otherwise its end is missing. */
  needsShortest?: boolean;
}

/** What is drawn first lies lowest. */
const layers = ["picture", "strokes", "line", "table", "text", "cross", "signature", "legend"] as const;
export type Content =
  | { kind: "text"; text: string; font: Font; align: Align; whole?: Whole }
  /** `heightAt`: how high it is when it begins there. `mayVanish`: without rows it takes no room, and what is below moves up. */
  | { kind: "table"; heightAt: (y: number) => number; mayVanish: boolean }
  /** What keeps its size. `line` is also a frame. `signature` is a box to sign in: where the end of a page would cut it, it goes to the next page. */
  | { kind: Exclude<(typeof layers)[number], "text" | "table"> };

/** Places are in hundredths of an inch. `y` goes on counting over the pages, without their margins. */
export interface Placed<Key> {
  /** Of the field it came from: a text that goes on on the next page is there twice. */
  key: Key;
  x: number;
  y: number;
  width: number;
  height: number;
  growth: Growth;
  content: Content;
}

export interface Layout<Key> {
  /** Of a page as one reads it. */
  width: number;
  height: number;
  /** Labels and prescriptions are always one page and use all of it. Others leave room at the top and bottom when they need several. */
  isOnePage: boolean;
  /** It lies on its side. Its width and height are given as one reads it all the same; only the place of a signature on a later page needs this. */
  isLandscape?: boolean;
  /** A prescription, or a sheet for several. Names and addresses on it move nothing that is prescribed, and it is never on two papers. */
  prescribed?: "One" | "Several" | undefined;
  fields: readonly Placed<Key>[];
}

/**
 * One that is on this page, at its place there, with the text and the font that came out: `content.font.size` has the points to draw it with, which are fewer than
 * the layout's where the text was set smaller.
 */
export interface OnPage<Key> extends Placed<Key> {
  pieces: readonly (Piece & { cut: boolean })[];
  /** Of the letters on paper: their size in hundredths of an inch, and the font that is drawn. */
  letters: { size: number; family: string } | null;
  /** Where its last line is cut, if it is. */
  foot: number | null;
}
export interface Page<Key> {
  fields: readonly OnPage<Key>[];
}

/** Fonts print 100 / 96 larger than they were on the screen, so each field is made so much larger. */
const printLarger = 1.04;
/** The reverse, for what fits on a page. */
const printRoom = 0.96;
/** More rounds than any text has pages. */
const rounds = 1000;
/** By how much a text gets smaller at a time, in points. */
const smallerBy = 0.5;
/** What counting alone can make of a difference, as the Windows app allows it. */
const nearly = 0.1;

const fontOf = ({ content }: Placed<unknown>): Font | null => (content.kind === "text" ? content.font : null);
/** The fonts that nobody has and that are drawn with the nearest one, each once. Whoever prints is told. */
export const unknownFonts = (fields: readonly Placed<unknown>[]): readonly string[] => [
  ...new Set(
    fields.flatMap((field) => {
      const font = fontOf(field);
      return font && !isKnown(font) ? [font.family] : [];
    }),
  ),
];
const lettersOf = Letters.of;

const marginsOf = ({ isOnePage }: Layout<unknown>) => (isOnePage ? { top: 0, bottom: 0 } : { top: 40, bottom: 60 });

const byPlace = (one: Placed<unknown>, other: Placed<unknown>) => one.y - other.y || one.x - other.x;
const byLayer = (one: Placed<unknown>, other: Placed<unknown>) =>
  layers.indexOf(one.content.kind) - layers.indexOf(other.content.kind) || one.y - other.y;

class Sheet<Key> {
  readonly #height: number;
  /** By which the pages are counted for a signature. */
  readonly #edge: number;
  readonly #isOnePage: boolean;
  readonly #top: number;
  readonly #bottom: number;
  readonly #prescribed: Layout<Key>["prescribed"];
  fields: Placed<Key>[];

  constructor(layout: Layout<Key>) {
    this.#height = layout.height;
    this.#edge = layout.isLandscape ? layout.width : layout.height;
    this.#isOnePage = layout.isOnePage;
    this.#prescribed = layout.prescribed;
    const { top, bottom } = marginsOf(layout);
    this.#top = top;
    this.#bottom = bottom;
    this.fields = layout.fields.map((field) => ({ ...field }));
  }

  /** The part of a page that moves on from one to the next. */
  get #printable(): number {
    return this.#height - this.#top - this.#bottom;
  }

  #at(at: number): Placed<Key> {
    return this.fields[at] as Placed<Key>;
  }

  /** From top to bottom each field that may grow is measured and moves others. */
  grow(): void {
    this.fields.sort(byPlace);
    for (let at = 0; at < this.fields.length; at++) {
      const field = this.#at(at);
      const { content, growth, height } = field;
      if (content.kind === "signature") this.#keepWhole(at);
      if (growth === "None" || (content.kind !== "text" && content.kind !== "table")) continue;
      const needed = content.kind === "text" ? printedHeight(content, field.width) : content.heightAt(field.y);
      // What is below makes room for the field as it is printed, but the field keeps the height that was measured.
      const printed = Math.ceil(needed * printLarger);
      if (printed <= height && !(content.kind === "table" && content.mayVanish)) continue;
      if (this.#prescribed && isLimited(field)) {
        field.height = Math.min(needed, height + makeRoom(this.fields, field, printed - height, this.#height));
        continue;
      }
      field.height = needed;
      if (growth === "FillDown") continue;
      if (growth === "DownLocal") this.#moveTouched(at, printed - height);
      else if (printed < height) this.#moveUp(at, height);
      else this.#moveBelow(at, printed - height);
    }
  }

  /**
   * To the next page, with everything below it. For a page that lies on its side the Windows app counts the pages here by the longer edge, so that
   * the box stands lower than it would have to. Here it stands at the same place.
   */
  #keepWhole(at: number): void {
    const field = this.#at(at);
    const { y, height } = field;
    const end = this.#pageEnd(y);
    const printable = this.#edge - this.#top - this.#bottom;
    if (this.#isOnePage || height > printable || printable < 1 || y > end || y + height <= end) return;
    const next = Math.ceil((y - this.#top) / printable) * printable + this.#top + 1;
    this.#moveBelow(at, next - y);
    field.y = next;
  }

  #moveBelow(at: number, amount: number): void {
    const { y } = this.#at(at);
    for (const field of this.fields) if (field.y > y) field.y += amount;
  }

  /** What the grown field touches, what that touches, and what stands beside any of it. */
  #moveTouched(at: number, amount: number): void {
    const grown = this.#at(at);
    const touches = (from: Placed<Key>, other: Placed<Key>) =>
      // One more, as edges that only meet don't count.
      from.x < other.x + other.width &&
      other.x < from.x + from.width &&
      from.y < other.y + other.height &&
      other.y < from.y + from.height + amount + 1;
    const below = this.fields.filter((other) => other !== grown && other.y > grown.y);
    const moved = below.filter((other) => touches(grown, other));
    const isMoved = new Set(moved);
    const heights = new Set(moved.map(({ y }) => y));
    for (let next = 0; next < moved.length; next++) {
      const from = moved[next] as Placed<Key>;
      for (const field of below) {
        if (isMoved.has(field) || !(heights.has(field.y) || touches(from, field))) continue;
        isMoved.add(field);
        heights.add(field.y);
        moved.push(field);
      }
    }
    for (const field of moved) field.y += amount;
  }

  /** For a field that became lower than it was. */
  #moveUp(at: number, old: number): void {
    const field = this.#at(at);
    let top = field.y;
    const bottom = top + old;
    let amount = old - field.height;
    // Fields that have vanished already don't count.
    const others = this.fields.filter((other) => other !== field && other.height > 0);
    if (others.some(({ y }) => y === top)) return;
    // The lowest foot of what reaches into the field's place from above.
    const feet = others
      .filter((one) => one.y < top && one.y + one.height > top && one.y + one.height < bottom)
      .map((one) => one.y + one.height);
    if (feet.length > 0 && amount > bottom - Math.max(...feet)) {
      top = Math.max(...feet);
      amount = bottom - top;
    }
    const beginnings = others.filter(({ y }) => y > top && y < bottom).map(({ y }) => y);
    if (beginnings.length > 0) amount = Math.min(amount, Math.min(...beginnings) - top);
    for (const one of this.fields) if (one.y > top) one.y -= amount;
  }

  pageCount(): number {
    return this.#pagesTo(
      Math.max(...this.fields.map(({ y, height }) => y + height), this.fields.length > 0 ? -Infinity : 0),
    );
  }

  /** How many pages it takes until here. */
  #pagesTo(end: number): number {
    if (this.#isOnePage || end <= this.#height || this.#printable < 1) return 1;
    return Math.max(1, Math.ceil((end - this.#top) / this.#printable));
  }

  /**
   * No paper without anything on it: where only the empty end of a text field would be on the last page, as of the notes of a referral slip that a long address has
   * moved, the field ends with the page before. Anything else there keeps the page. Who sets up a layout sees its fields as they are.
   */
  trimEmptyEnd(): void {
    const count = this.pageCount();
    if (count === 1) return;
    const shown = this.#pagesTo(Math.max(...this.fields.map(footShown)));
    if (shown >= count) return;
    const end = shown === 1 ? this.#height : this.#top + shown * this.#printable;
    for (const field of this.fields) {
      if (!wholeOf(field) || field.y + field.height <= end) continue;
      field.y = Math.min(field.y, end);
      field.height = end - field.y;
    }
  }

  /** Where the page ends on which this place is. */
  #pageEnd(y: number): number {
    if (this.pageCount() === 1) return this.#height;
    let end = this.#height - this.#bottom;
    while (end < y) end += this.#printable;
    return end;
  }

  /** Texts that reach over the end of a page are cut between two lines. */
  cut(): void {
    if (this.#isOnePage) return;
    this.fields.sort(byLayer);
    const count = this.fields.length;
    for (let first = 0; first < count; first++) {
      let next: number | null = first;
      for (let round = 0; round < rounds && next !== null; round++) next = this.#cutOne(next);
    }
  }

  /** Cuts one text at the end of its page, or moves it to the next. What has to be looked at again. */
  #cutOne(at: number): number | null {
    const field = this.#at(at);
    const { content } = field;
    if (content.kind !== "text") return null;
    const { text, font } = content;
    const letters = lettersOf(font, screenInch);
    const pageEnd = this.#pageEnd(field.y);
    const room = pageEnd - field.y;
    const needed = textHeight(content, field.width, room);
    const more = needed - field.height;
    // What takes only the free room has it all by now.
    const isStill = this.#prescribed && isLimited(field);
    if (field.growth !== "None" && more > 0 && !isStill) {
      field.height = needed;
      if (field.growth === "DownLocal") this.#moveTouched(at, more);
      else if (field.growth === "DownGlobal") this.#moveBelow(at, more);
    }
    const { y, width, height } = field;
    const fontHeight = Math.ceil(letters.pitch);
    if (y + height <= pageEnd || !text || fontHeight + 2 > this.#printable) return null;
    const usable = room * printRoom;
    const keeps = letters.fitting(text, width * printRoom, Math.floor(usable / letters.pitch));
    if (keeps === 0 || usable < fontHeight + 2) {
      const down = pageEnd + 1 - y;
      this.#moveTouched(at, down);
      field.y += down;
      return at;
    }
    const rest: Placed<Key> = { ...field, content: { ...content, text: text.slice(keeps) } };
    field.content = { ...content, text: text.slice(0, keeps) };
    field.height = needed;
    rest.y += needed;
    rest.height = printedHeight({ text: text.slice(keeps), font }, width);
    // What is below was placed for one field of the old height; both together can be higher.
    const growth = rest.height + needed - height;
    rest.height -= growth;
    this.fields.push(rest);
    this.#moveTouched(this.fields.length - 1, growth + 1);
    rest.height += growth;
    rest.y += 1;
    return this.fields.length - 1;
  }

  /** Whether a text that isn't to end without a word isn't on the paper to its end. */
  #lacks({ y, width, height, content }: Placed<Key>, withTails: boolean): boolean {
    if (content.kind !== "text" || !content.whole) return false;
    const text = content.text.trimEnd();
    // One of 1 by 1 is one that nobody is to see.
    if (!text || width <= 0 || height <= 0 || (width <= 2 && height <= 2)) return false;
    // On a paper that is always one page, what a field that grew has below its end is lost.
    const page = this.#isOnePage ? this.#height - y : Number.POSITIVE_INFINITY;
    if (page <= 0) return true;
    const letters = lettersOf(content.font, paperInch);
    const { baseline, foot } = letters.reach(text, widthToPrint(letters, text, width, height) * printLarger);
    return (
      (content.whole.tails || withTails ? (baseline + foot) / 2 : baseline) >
      Math.min(height * printLarger, page) + nearly
    );
  }

  /**
   * Sets a text as much smaller as it has to be. Once it has to, half of its tails are to be seen too, if a size that it may have allows that: its feet alone are
   * enough only where the layout's own size has room for them. Without room in any size it stays as large as the layout has it, as it is cut anyway.
   */
  #hasRoom(field: Placed<Key>, smallest: number | null): boolean {
    const { content } = field;
    if (content.kind !== "text" || !this.#lacks(field, false)) return true;
    const { font } = content;
    for (const withTails of [true, false])
      for (let size = font.size - smallerBy; smallest !== null && size >= smallest; size -= smallerBy) {
        field.content = { ...content, font: { ...font, size } };
        if (!this.#lacks(field, withTails)) return true;
      }
    field.content = content;
    return false;
  }

  /** Sets smaller or shorter what may be. Returns what has no room as it is: nothing moves for it any more. */
  makeFit(): readonly Whole[] {
    return this.fields.flatMap((field) => {
      const { content } = field;
      if (content.kind !== "text" || !content.whole) return [];
      const { smallest, shorter = [] } = content.whole;
      if (this.#hasRoom(field, smallest)) return [];
      let isShort = false;
      for (const text of shorter) {
        field.content = { ...content, text };
        isShort = this.#hasRoom(field, smallest);
        if (isShort) break;
      }
      return [{ ...content.whole, refuses: content.whole.refuses || (!isShort && !!content.whole.needsShortest) }];
    });
  }

  /** Whether a text goes on below the end of the page, in as much of it as its field shows. */
  endsBelow(withTails: boolean): boolean {
    return this.fields.some(({ y, width, height, content }) => {
      const text = content.kind === "text" && content.whole ? content.text.trimEnd() : "";
      if (content.kind !== "text" || !text || width <= 2 || height <= 2) return false;
      const letters = lettersOf(content.font, paperInch);
      const { baseline, foot } = letters.reach(text, widthToPrint(letters, text, width, height) * printLarger);
      return Math.min(withTails ? (baseline + foot) / 2 : baseline, height * printLarger) > this.#height - y + nearly;
    });
  }

  page(at: number, count: number, spills: boolean): Page<Key> {
    const above = at * this.#printable;
    const foot = above + this.#height - this.#bottom;
    const isHere = ({ y, height, content }: Placed<Key>) => {
      // A line without height just at the end of a page belongs to this one.
      const isLevel = content.kind === "line" && height === 0;
      if (at < count - 1 && y >= foot) return isLevel && y === foot;
      const end = y + height - this.#top;
      return !(at > 0 && (end < above || (end === above && (height !== 0 || isLevel))));
    };
    return {
      fields: this.fields.filter(isHere).map((field) => {
        const here = { ...field, y: field.y - above };
        return { ...here, ...linesOf(here, spills) };
      }),
    };
  }
}

type Words = Pick<Extract<Content, { kind: "text" }>, "text" | "font">;

const textHeight = ({ text, font }: Words, width: number, room: number | null): number =>
  Math.floor(lettersOf(font, screenInch).height(text, width, room));

/** The same for a field that grows. A printer sometimes needs a line more than was measured on the screen. */
function printedHeight({ text, font }: Words, width: number): number {
  const height = textHeight({ text, font }, width, null);
  const { baseline, foot } = lettersOf(font, paperInch).reach(text.trimEnd(), width * printLarger);
  return !text.trim() || baseline <= height * printLarger ? height : Math.ceil(foot / printLarger);
}

/** Where the last thing of a field that can be seen ends: a text has no frame of its own. By both measures, that of the screen and that of the paper. */
function footShown({ content, y, width, height }: Placed<unknown>): number {
  if (content.kind !== "text" || !content.whole) return y + height;
  if (!content.text.trim()) return 0;
  const { foot } = lettersOf(content.font, paperInch).reach(content.text.trimEnd(), width * printLarger);
  return y + Math.min(height, Math.ceil(Math.max(textHeight(content, width, null) * printLarger, foot)) + 1);
}

/** Up to 2 percent more than the field has, if the text then keeps a line that it would lose. */
function widthToPrint(letters: Letters, words: string, width: number, height: number): number {
  const text = words.trimEnd();
  const more = Math.ceil(width * 1.02);
  const hasRoom = (wide: number) => letters.reach(text, wide * printLarger).baseline <= height * printLarger;
  return !text || width <= 0 || height <= 0 || hasRoom(width) || !hasRoom(more) ? width : more;
}

function linesOf(
  { content, x, y, width, height }: Placed<unknown>,
  spills: boolean,
): Omit<OnPage<unknown>, keyof Placed<unknown>> {
  if (content.kind !== "text") return { pieces: [], letters: null, foot: null };
  const letters = lettersOf(content.font, paperInch);
  const wide = widthToPrint(letters, content.text, width, height);
  const room = { x, y, width: wide * printLarger, height: spills ? 0 : height * printLarger };
  const pieces = content.text.trim() ? letters.drawn(content.text, room, content.align) : [];
  return {
    pieces,
    letters: { size: letters.size, family: letters.family },
    foot: pieces.some(({ cut }) => cut) ? y + room.height : null,
  };
}

/** Sets a text a step smaller, if it may be. */
function setSmaller(field: Placed<unknown>): boolean {
  const { content } = field;
  const smallest = content.kind === "text" ? content.whole?.smallest : null;
  if (content.kind !== "text" || smallest == null || content.font.size - smallerBy < smallest) return false;
  field.content = { ...content, font: { ...content.font, size: content.font.size - smallerBy } };
  return true;
}

const wholeOf = ({ content }: Placed<unknown>): Whole | undefined =>
  content.kind === "text" ? content.whole : undefined;

/**
 * A long address moves what is below it off a label, which no field by itself shows. So names and addresses get smaller, all by the same steps, and the sheet is
 * laid out anew each time, until nothing ends below the page or they are as small as they may be.
 */
function smallerTogether<Key>(layout: Layout<Key>): Layout<Key> {
  if (!layout.isOnePage || layout.prescribed) return layout;
  const fields = layout.fields.map((field) => ({ ...field }));
  // As with a text by itself: once they have to be smaller, half of the tails are to be seen too.
  for (let round = 0; ; round++) {
    const sheet = new Sheet({ ...layout, fields });
    sheet.grow();
    const names = fields.filter((field) => wholeOf(field)?.is === "Address");
    if (!sheet.endsBelow(round > 0) || !names.map(setSmaller).includes(true)) return { ...layout, fields };
  }
}

export interface LaidOut<Key> {
  /** What lies lowest first. */
  pages: readonly Page<Key>[];
  /** Texts that have no room and without which there is no paper, by their names, each once. */
  refused: readonly string[];
  /** A prescription would stand on two papers, its signature on another one than its drug. Then there is no paper either. */
  isApart: boolean;
  /** Texts that end at the foot of their place, so that their end is missing. Somebody is asked before. */
  cut: readonly string[];
}

/** A filled layout as it is printed. `spills`, for the screen: a text that is too long for its field goes on below it, which no paper does, and nothing is refused. */
export function laidOut<Key>(layout: Layout<Key>, { spills = false }: { spills?: boolean } = {}): LaidOut<Key> {
  const sheet = new Sheet(smallerTogether(layout));
  const stood = new Map(sheet.fields.map((field) => [field, field.y]));
  sheet.grow();
  // On the screen somebody is to type into an empty field.
  if (!spills) sheet.trimEmptyEnd();
  if (!spills && isApart(layout, sheet, stood)) return { pages: [], refused: [], isApart: true, cut: [] };
  sheet.cut();
  sheet.fields.sort(byLayer);
  const count = sheet.pageCount();
  const lacking = sheet.makeFit();
  const named = (refuses: boolean) => [
    ...new Set(lacking.filter((one) => one.refuses === refuses).map(({ name }) => name)),
  ];
  return {
    pages: Array.from({ length: count }, (_, at) => sheet.page(at, count, spills)),
    refused: named(true),
    isApart: false,
    cut: named(false),
  };
}

/** Its pages alone. */
export const pagesOf = <Key>(layout: Layout<Key>, how: { spills?: boolean } = {}): readonly Page<Key>[] =>
  laidOut(layout, how).pages;

/**
 * How many lines of a text aren't seen on paper, as its field is too low and doesn't grow: lines that are gone, and a last one of which the foot
 * of the field takes more than the tails of its letters. 0: all is there.
 */
export function linesCutOff(field: Omit<Placed<unknown>, "key">): number {
  const { content, growth, width, height } = field;
  if (content.kind !== "text" || growth !== "None" || height <= 0) return 0;
  const letters = lettersOf(content.font, paperInch);
  const text = content.text.trimEnd();
  const wide = widthToPrint(letters, text, width, height) * printLarger;
  const all = letters.lines(text, wide, null, "word").length;
  const seen = Math.floor((height * printLarger - letters.ascent) / letters.pitch + 1 + 1e-6);
  return Math.max(0, all - Math.max(0, seen));
}

/** How wide a text without line ends is on paper, in hundredths of an inch. The line that it stands in needs a third of the letters' size more. */
export function widthOf(text: string, font: Font): number {
  const letters = lettersOf(font, paperInch);
  const pieces = letters.drawn(text, { x: 0, y: 0, width: 0, height: 0 }, "Left");
  const last = pieces.at(-1);
  return last ? last.x + last.width - (pieces[0]?.x ?? 0) : 0;
}

/** Where the last thing of a sheet ends once its texts have grown, as if it had one endless page; also a text that goes on below a place that doesn't grow. */
export function endOf(layout: Layout<unknown>): number {
  const sheet = new Sheet(layout);
  sheet.grow();
  return sheet.fields.reduce((end, field) => {
    const { content, width } = field;
    const isLonger = content.kind === "text" && linesCutOff(field) > 0;
    const needed = isLonger ? textHeight(content, width, null) * printLarger : 0;
    return Math.max(end, field.y + Math.max(field.height, needed));
  }, 0);
}
