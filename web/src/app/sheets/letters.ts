// SPDX-License-Identifier: AGPL-3.0-or-later
// Where a text is broken into lines, and how high it is: as crates/paper/src/text.rs does it for the web server's PDFs, rule for rule and in the same
// order, so that both come to the same numbers. crates/paper/tests/cases.json holds them together. Change neither alone.
import { faces, knownHeights, matches, nearest, otherwise, standIns } from "../font-measures.data";

export interface Font {
  /** As the layout names it. */
  family: string;
  /** In points. */
  size: number;
  isBold: boolean;
}

/** Free room at each end of a line, as a part of the font's size. */
const side = 1 / 6;
/** How much wider a letter counts where lines are broken and placed than it is drawn. */
const spread = 1.03;
/** What is added below the last line, as a part of the font's size. */
const foot = 1 / 8;
/** Differences that come from counting only. */
const nothing = 1e-6;
/** Units in an inch on paper. */
export const paperInch = 100;
/** Units in an inch on the picture with which the Windows app measures. */
export const screenInch = 96;
/** From one place for tabs to the next. */
const tab = 50;

// ---- Which font is drawn ---------------------------------------------------------------------------------------------------------------

interface Face {
  family: string;
  ascent: number;
  descent: number;
  pitch: number;
  widths: ReadonlyMap<number, number>;
}

const isSame = (one: string, other: string) => one.toLowerCase() === other.toLowerCase();

function unpacked(text: string, em: number): ReadonlyMap<number, number> {
  const widths = new Map<number, number>();
  for (const part of text.split(";")) {
    const [start = "", ...runs] = part.split(" ");
    let code = Number.parseInt(start, 16);
    for (const run of runs) {
      const [wide, times = "1"] = run.split("*");
      for (let at = 0; at < Number(times); at++) widths.set(code++, Number(wide) / em);
    }
  }
  return widths;
}

const read = new Map<string, Face | null>();
/** A font by its own name. Its widths are unpacked once, when somebody needs them. */
function drawnFace(family: string, isBold: boolean): Face | null {
  const key = `${family.toLowerCase()} ${isBold}`;
  const known = read.get(key);
  if (known !== undefined) return known;
  const one = faces.find((face) => face.isBold === isBold && isSame(face.family, family));
  const face = one
    ? {
        family: one.family,
        ascent: one.ascent / one.em,
        descent: one.descent / one.em,
        pitch: one.pitch / one.em,
        widths: unpacked(one.widths, one.em),
      }
    : null;
  read.set(key, face);
  return face;
}

/** The font itself, the one with the same widths, or what somebody has said that stands in. */
function ownFace({ family, isBold }: Font): Face | null {
  const match = matches.find(([named]) => isSame(named, family))?.[1];
  const exact = drawnFace(family, isBold) ?? (match ? drawnFace(match, isBold) : null);
  if (exact) return exact;
  const other = standIns.find(({ named }) => isSame(named, family));
  const face = other ? drawnFace(other.drawn, isBold) : null;
  return other && face ? { ...face, ascent: other.ascent, descent: other.descent, pitch: other.pitch } : null;
}

/** For any other name the nearest one, as the web server does it. All that is drawn is in `faces`. */
function faceOf(font: Font): Face {
  const own = ownFace(font);
  if (own) return own;
  const family = font.family.trim();
  const like = nearest.find(([named]) => isSame(named, family))?.[1] ?? otherwise;
  const face = drawnFace(like, font.isBold) as Face;
  const known = knownHeights.find(({ named }) => isSame(named, family));
  return known ? { ...face, ascent: known.ascent, descent: known.descent, pitch: known.pitch } : face;
}

/** Whether papers are drawn with it or its like. Otherwise it is the nearest one, and whoever prints is told. */
export const isKnown = (font: Font): boolean => ownFace(font) !== null;

// ---- Lines ----------------------------------------------------------------------------------------------------------------------------

/** One line: which part of the text it shows, and where the next one begins. Its width is the one that counts, not the one that is drawn. */
export interface Line {
  start: number;
  end: number;
  next: number;
  width: number;
}

/** A piece of a line that is drawn at once: all of it, or what stands between two tabs. */
export interface Piece {
  x: number;
  baseline: number;
  text: string;
  width: number;
}

export type Align = "Left" | "Center" | "Right";
export interface Area {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** What is left when there is more text than room: every letter that fits, or every word. */
type Trim = "letter" | "word";

const isLetter = (sign: string) => /\p{Alphabetic}/u.test(sign);
const isControl = (sign: string) => /\p{Cc}/u.test(sign);

/** A font in one size. */
export class Letters {
  readonly size: number;
  /** The font that is drawn. */
  readonly family: string;
  /** From line to line. */
  readonly pitch: number;
  readonly ascent: number;
  readonly descent: number;
  readonly #widths: ReadonlyMap<number, number>;

  private constructor(face: Face, size: number) {
    this.size = size;
    this.family = face.family;
    this.pitch = face.pitch * size;
    this.ascent = face.ascent * size;
    this.descent = face.descent * size;
    this.#widths = face.widths;
  }

  static of(font: Font, inch: number): Letters {
    return new Letters(faceOf(font), (font.size / 72) * inch);
  }

  /** The characters that the font lacks, each once. */
  lacking(text: string): readonly string[] {
    return [...new Set(text)].filter((sign) => !isControl(sign) && !this.#widths.has(sign.codePointAt(0) ?? 0));
  }

  #width(sign: string): number {
    return (this.#widths.get(sign.codePointAt(0) ?? 0) ?? 0) * this.size;
  }

  #line(text: string, start: number, room: number | null, isFilled: boolean): Line {
    let line: Line = { start, end: start, next: text.length, width: 0 };
    // Where the line would end if the next word didn't fit.
    let possible: Line | null = null;
    let width = 0;
    for (let at = start; at < text.length; ) {
      const sign = String.fromCodePoint(text.codePointAt(at) ?? 0);
      const after = at + sign.length;
      if (sign === "\r" || sign === "\n")
        return { ...line, next: sign === "\r" && text[after] === "\n" ? after + 1 : after };
      if (sign === " " || sign === "\t") {
        width += sign === " " ? this.#width(sign) * spread : tab - (width % tab);
        possible = { ...line, next: after };
      } else {
        width += this.#width(sign) * spread;
        if (at > start && room !== null && width > room)
          return possible && !isFilled ? possible : { ...line, next: at };
        line = { ...line, end: after, width };
        if (sign === "-" && isLetter(String.fromCodePoint(text.codePointAt(after) ?? 0)))
          possible = { ...line, next: after };
      }
      at = after;
    }
    return line;
  }

  /** The lines of a text in a field. Without a width or height there is no limit. */
  lines(text: string, width: number | null, height: number | null, trim: Trim): readonly Line[] {
    const room = width !== null && width > 0 ? Math.max(0, width - 2 * side * this.size) + nothing : null;
    const lines: Line[] = [];
    let start = 0;
    let top = 0;
    while (start < text.length && (height === null || top + nothing < height)) {
      top += this.pitch;
      const isLast = height !== null && top + nothing >= height;
      const line = this.#line(text, start, room, isLast && trim === "letter");
      start = line.next;
      lines.push(line);
    }
    return lines;
  }

  /** How high a text is in a field of this width. */
  height(text: string, width: number, height: number | null = null): number {
    const count = this.lines(text, width, height, "word").length;
    if (count === 0) return 0;
    const needed = count * this.pitch + foot * this.size;
    return height === null ? needed : Math.min(needed, height);
  }

  /** How far down a text reaches in a field of this width: where the letters of its last line stand, and where their tails end. */
  reach(text: string, width: number): { baseline: number; foot: number } {
    const lines = Math.max(1, this.lines(text, width, null, "word").length);
    const baseline = (lines - 1) * this.pitch + this.ascent;
    return { baseline, foot: baseline + this.descent };
  }

  /** How much of a text fits into so many whole lines. */
  fitting(text: string, width: number, lines: number): number {
    // Half a line less, so that counting can't make one too many of it.
    return this.lines(text, width, (lines - 0.5) * this.pitch, "word").at(-1)?.next ?? 0;
  }

  /**
   * The pieces of a text in a field. `cut`: what is seen of them, where the foot of the field cuts the last line. A width or height of 0 is no
   * limit.
   */
  drawn(text: string, field: Area, align: Align): readonly (Piece & { cut: boolean })[] {
    const height = field.height > 0 ? field.height : null;
    const ahead = side * this.size;
    return this.lines(text, field.width > 0 ? field.width : null, height, "letter").flatMap((line, at) => {
      const x =
        align === "Left"
          ? field.x + ahead
          : align === "Center"
            ? field.x + (field.width - line.width) / 2
            : field.x + field.width - ahead - line.width;
      const baseline = field.y + at * this.pitch + this.ascent;
      const cut = height !== null && baseline + this.descent > field.y + height;
      return this.#pieces(text.slice(line.start, line.end), x).map((piece) => ({ ...piece, baseline, cut }));
    });
  }

  #pieces(line: string, x: number): readonly Omit<Piece, "baseline">[] {
    let width = 0;
    return line.split("\t").flatMap((part, at) => {
      if (at > 0) width += tab - (width % tab);
      const from = x + width;
      const wide = [...part].reduce((sum, sign) => sum + this.#width(sign), 0);
      width += wide * spread;
      const text = [...part].filter((sign) => !isControl(sign)).join("");
      return text.trim() ? [{ x: from, text, width: wide }] : [];
    });
  }
}
