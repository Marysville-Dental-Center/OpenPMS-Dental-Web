// SPDX-License-Identifier: AGPL-3.0-or-later
// A filled layout on its pages: what grows with its text and moves what is below, where a text goes on on the next page, and where each line
// stands. As crates/paper/src/sheet.rs does it for the web server's PDFs, step for step; crates/paper/tests/cases.json holds both together. The
// editor, the page that fills a sheet and the browser's print have all this from here, and no rule of their own.
import { type Align, type Font, Letters, type Piece, paperInch, screenInch } from "./letters";

export type Growth = "None" | "DownLocal" | "DownGlobal";

/** What is drawn first lies lowest. */
const layers = ["picture", "strokes", "line", "table", "text", "cross", "signature", "legend"] as const;
export type Content =
  | { kind: "text"; text: string; font: Font; align: Align }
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
  fields: readonly Placed<Key>[];
}

/** One that is on this page, at its place there. */
export interface OnPage<Key> extends Placed<Key> {
  pieces: readonly (Piece & { cut: boolean })[];
  /** Of the letters on paper: their size in hundredths of an inch, and the font that is drawn. */
  letters: { size: number; family: string } | null;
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

const fontOf = ({ content }: Placed<unknown>): Font | null => (content.kind === "text" ? content.font : null);
/** The fonts that no paper can be drawn with, each once. */
export const unknownFonts = (fields: readonly Placed<unknown>[]): readonly string[] => [
  ...new Set(
    fields.flatMap((field) => {
      const font = fontOf(field);
      return font && !Letters.of(font, paperInch) ? [font.family] : [];
    }),
  ),
];
/** What a font is measured and drawn as that no paper can be drawn with. Whoever shows it says so (`unknownFonts`). */
const instead = "Arial";
const lettersOf = (font: Font, inch: number): Letters =>
  Letters.of(font, inch) ?? (Letters.of({ ...font, family: instead }, inch) as Letters);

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
  fields: Placed<Key>[];

  constructor(layout: Layout<Key>) {
    this.#height = layout.height;
    this.#edge = layout.isLandscape ? layout.width : layout.height;
    this.#isOnePage = layout.isOnePage;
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
      const needed = content.kind === "text" ? textHeight(field, null) : content.heightAt(field.y);
      // What is below makes room for the field as it is printed, but the field keeps the height that was measured.
      const printed = Math.ceil(needed * printLarger);
      if (printed <= height && !(content.kind === "table" && content.mayVanish)) continue;
      field.height = needed;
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
    const end = Math.max(...this.fields.map(({ y, height }) => y + height), this.fields.length > 0 ? -Infinity : 0);
    if (this.#isOnePage || end <= this.#height || this.#printable < 1) return 1;
    return Math.max(1, Math.ceil((end - this.#top) / this.#printable));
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
    const needed = textHeight(field, room);
    const more = needed - field.height;
    if (field.growth !== "None" && more > 0) {
      field.height = needed;
      if (field.growth === "DownLocal") this.#moveTouched(at, more);
      else this.#moveBelow(at, more);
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
    rest.height = Math.floor(letters.height(text.slice(keeps), width));
    // What is below was placed for one field of the old height; both together can be higher.
    const growth = rest.height + needed - height;
    rest.height -= growth;
    this.fields.push(rest);
    this.#moveTouched(this.fields.length - 1, growth + 1);
    rest.height += growth;
    rest.y += 1;
    return this.fields.length - 1;
  }

  page(at: number, count: number, spills: boolean): Page<Key> {
    const above = at * this.#printable;
    const isHere = ({ y, height }: Placed<Key>) => {
      const isLater = y >= above + this.#height - this.#bottom && at < count - 1;
      // A line has no height. One just at the end of a page would be on neither of the two, as in the Windows app; here the next page has it.
      const end = y + height - this.#top;
      return !isLater && !(at > 0 && (end < above || (end === above && height !== 0)));
    };
    return {
      fields: this.fields.filter(isHere).map((field) => {
        const here = { ...field, y: field.y - above };
        return { ...here, ...linesOf(here, spills) };
      }),
    };
  }
}

function textHeight({ content, width, height }: Placed<unknown>, room: number | null): number {
  if (content.kind !== "text") return height;
  return Math.floor(lettersOf(content.font, screenInch).height(content.text, width, room));
}

function linesOf(
  { content, x, y, width, height }: Placed<unknown>,
  spills: boolean,
): Omit<OnPage<unknown>, keyof Placed<unknown>> {
  if (content.kind !== "text") return { pieces: [], letters: null };
  const letters = lettersOf(content.font, paperInch);
  const room = { x, y, width: width * printLarger, height: spills ? 0 : height * printLarger };
  return {
    pieces: content.text.trim() ? letters.drawn(content.text, room, content.align) : [],
    letters: { size: letters.size, family: letters.family },
  };
}

/**
 * The pages of a filled layout, what lies lowest first. `spills`: a text that is too long for a field that doesn't grow goes on below it. Otherwise
 * it ends there, as on the web server's paper of a label; on that of other sheets its place grows.
 */
export function pagesOf<Key>(layout: Layout<Key>, { spills = false }: { spills?: boolean } = {}): readonly Page<Key>[] {
  const sheet = new Sheet(layout);
  sheet.grow();
  sheet.cut();
  sheet.fields.sort(byLayer);
  const count = sheet.pageCount();
  return Array.from({ length: count }, (_, at) => sheet.page(at, count, spills));
}

/**
 * How many lines of a text aren't seen on paper, as its field is too low and doesn't grow: lines that are gone, and a last one of which the foot
 * of the field takes more than the tails of its letters. 0: all is there.
 */
export function linesCutOff(field: Omit<Placed<unknown>, "key">): number {
  const { content, growth, width, height } = field;
  if (content.kind !== "text" || growth !== "None" || height <= 0) return 0;
  const letters = lettersOf(content.font, paperInch);
  const text = content.text.trimEnd();
  const all = letters.lines(text, width * printLarger, null, "word").length;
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
    const needed = linesCutOff(field) > 0 ? textHeight(field, null) * printLarger : 0;
    return Math.max(end, field.y + Math.max(field.height, needed));
  }, 0);
}
