// SPDX-License-Identifier: AGPL-3.0-or-later
// What an auto note is made of: text with prompts, [Prompt:"Shade"], that staff answer one after the other. A prompt is a text, one answer of a
// list, or several. An answer can bring in another auto note, with prompts of its own. Rules only; the panel for it is in AutoNote.tsx.
import type { ListRows } from "./lists";

/** All names and texts in it are the practice's own. */
export type AutoNote = ListRows["AutoNotes"];
export type Kind = "Text" | "OneResponse" | "MultiResponse";

export interface Prompt {
  name: string;
  /** What it asks. */
  label: string;
  kind: Kind;
  /** The answers of a list. */
  options: readonly string[];
  /** What stands in the field of a text at the beginning. */
  usual: string;
}

/** The practice's auto notes and prompts, by their names. */
export interface Book {
  textOf: (name: string) => string | undefined;
  prompt: (name: string) => Prompt | undefined;
}

const kinds: ReadonlySet<string> = new Set<Kind>(["Text", "OneResponse", "MultiResponse"]);
const plain = (text: string) => text.replace(/\r\n?/g, "\n");

export function bookOf(notes: readonly AutoNote[], controls: readonly ListRows["AutoNoteControls"][]): Book {
  const texts = new Map(notes.map((one) => [one.AutoNoteName, plain(one.MainText)]));
  const prompts = new Map(
    controls.flatMap(({ Descript, ControlType, ControlLabel, ControlOptions }) => {
      if (!kinds.has(ControlType)) return [];
      const kind = ControlType as Kind;
      const usual = plain(ControlOptions);
      const options = kind === "Text" ? [] : usual.split("\n").filter(Boolean);
      const prompt: Prompt = {
        name: Descript,
        label: ControlLabel,
        kind,
        options,
        usual: kind === "Text" ? usual : "",
      };
      return [[Descript, prompt] as const];
    }),
  );
  return { textOf: (name) => texts.get(name), prompt: (name) => prompts.get(name) };
}

// ---- Completed Procedures --------------------------------------------------------------------------------------------------------------

const builtIn = "Completed Procedures";
const builtInText = `[Prompt:"${builtIn}"]`;

/**
 * The prompt that the program answers itself, with a line for each completed procedure of the note. `lines` null: the note is none of a
 * procedure, and the prompt goes. While no procedure is completed it stays, for later. A prompt of the practice's own with this name goes before.
 */
export function withProcedures(text: string, lines: readonly string[] | null, book: Book): string {
  if (!text.includes(builtInText) || book.prompt(builtIn)) return text;
  return lines === null || lines.length > 0 ? text.replaceAll(builtInText, () => (lines ?? []).join("\n")) : text;
}

// ---- Reading ---------------------------------------------------------------------------------------------------------------------------

/** One prompt at one place. */
export interface Blank {
  /** Its place: the same prompt can stand in a note twice. */
  id: string;
  prompt: Prompt;
}
export type Piece = string | Blank;

const promptPattern = /\[Prompt:"([a-zA-Z_0-9 ]+)"\]/g;
/** Whether something in it is still to be answered. */
export const hasPrompts = (text: string): boolean => text.search(promptPattern) >= 0;
export const promptText = ({ prompt }: Blank): string => `[Prompt:"${prompt.name}"]`;

/** A prompt that the practice doesn't have stays as text. `id` keeps the blanks of several notes apart. */
export function read(text: string, id: string, book: Book, procedures: readonly string[] | null): readonly Piece[] {
  const whole = withProcedures(plain(text), procedures, book);
  const pieces: Piece[] = [];
  let done = 0;
  for (const match of whole.matchAll(promptPattern)) {
    const prompt = book.prompt(match[1] ?? "");
    if (!prompt) continue;
    if (match.index > done) pieces.push(whole.slice(done, match.index));
    pieces.push({ id: `${id}.${match.index}`, prompt });
    done = match.index + match[0].length;
  }
  if (done < whole.length) pieces.push(whole.slice(done));
  return pieces;
}

/** The auto note that an answer brings in: "Crown: {Sample crown note}". A name can have braces itself. Empty for none. */
export function noteIn(answer: string, { textOf }: Book): string {
  const open: number[] = [];
  for (let at = 0; at < answer.length; at++) {
    if (answer[at] === "{") open.push(at);
    if (answer[at] !== "}" || open.length === 0) continue;
    const name = answer.slice((open.pop() ?? 0) + 1, at);
    if (name && textOf(name) !== undefined) return name;
  }
  return "";
}

/** What of such an answer goes into the note itself. */
const wordsOf = (answer: string): string => (answer.includes(":") ? `${answer.slice(0, answer.indexOf(":"))}\n` : "");

// ---- Answering -------------------------------------------------------------------------------------------------------------------------

/** `words`: put in as they are, never read again for prompts. Open: it was passed over, and its prompt stays in the note. */
export type Answer = { words: string } | "open" | "removed";
export type Answers = ReadonlyMap<string, Answer>;

/** A part of the note as it stands now. */
export interface Shown {
  text: string;
  blank: Blank | null;
  isAnswered: boolean;
}

export function show(
  pieces: readonly Piece[],
  answers: Answers,
  book: Book,
  procedures: readonly string[] | null,
): readonly Shown[] {
  return pieces.flatMap((piece): readonly Shown[] => {
    if (typeof piece === "string") return [{ text: piece, blank: null, isAnswered: false }];
    const answer = answers.get(piece.id);
    if (answer === "removed") return [{ text: "", blank: piece, isAnswered: true }];
    if (answer === undefined || answer === "open")
      return [{ text: promptText(piece), blank: piece, isAnswered: false }];
    const name = piece.prompt.kind === "OneResponse" ? noteIn(answer.words, book) : "";
    if (!name) return [{ text: answer.words, blank: piece, isAnswered: true }];
    const nested = read((book.textOf(name) ?? "").replace(/\n$/, ""), `${piece.id}>${name}`, book, procedures);
    return [
      { text: wordsOf(answer.words), blank: piece, isAnswered: true },
      ...show(nested, answers, book, procedures),
    ];
  });
}

export const textOf = (shown: readonly Shown[]): string => shown.map(({ text }) => text).join("");
/** The prompts in the order in which they are asked. */
export const blanksOf = (shown: readonly Shown[]): readonly Blank[] => shown.flatMap(({ blank }) => blank ?? []);

/** Several answers, in the order of the list and with commas. */
export const joined = ({ options }: Prompt, chosen: ReadonlySet<string>): string =>
  options.filter((one) => chosen.has(one)).join(", ");

/** What was chosen of a list, when one comes back to it. */
export function chosenIn({ kind, options }: Prompt, words: string): ReadonlySet<string> {
  if (kind === "OneResponse") return new Set(options.filter((one) => one === words));
  const parts = new Set(words.split(", "));
  return new Set(options.filter((one) => parts.has(one) || words === one));
}

// ---- Choosing one ----------------------------------------------------------------------------------------------------------------------

type Def = ListRows["Defs"];

/** All of them by their folders: "Crowns and fillings / Sample crown note". Those without a folder come last. */
export function listed(notes: readonly AutoNote[], defs: readonly Def[]): readonly { value: number; text: string }[] {
  const folders = defs
    .filter((one) => one.Category === "AutoNoteCats" && !one.IsHidden)
    .toSorted((one, other) => one.ItemOrder - other.ItemOrder);
  const isFolder = (number: string | number | null) => folders.some((one) => String(one.DefNum) === String(number));
  const sorted = notes.toSorted((one, other) => one.AutoNoteName.localeCompare(other.AutoNoteName));
  const choice = (path: string) => (one: AutoNote) => ({ value: one.AutoNoteNum, text: path + one.AutoNoteName });
  const within = (folder: Def, path: string, above: readonly number[]): { value: number; text: string }[] => {
    const here = `${path}${folder.ItemName} / `;
    const all = [...above, folder.DefNum];
    return [
      ...folders
        .filter((one) => one.ItemValue === String(folder.DefNum) && !all.includes(one.DefNum))
        .flatMap((one) => within(one, here, all)),
      ...sorted.filter((one) => one.Category === folder.DefNum).map(choice(here)),
    ];
  };
  const inFolders = folders
    .filter((one) => !one.ItemValue.trim() || !isFolder(one.ItemValue))
    .flatMap((one) => within(one, "", []));
  // Also those of a folder that was hidden, or that lies in itself.
  const found = new Set(inFolders.map(({ value }) => value));
  return [...inFolders, ...sorted.filter((one) => !found.has(one.AutoNoteNum)).map(choice(""))];
}

/** Puts words in where the cursor was; at the end when nobody knows where. */
export const insertAt = (text: string, words: string, at: number | null = null): string => {
  const place = at === null ? text.length : Math.max(0, Math.min(at, text.length));
  return text.slice(0, place) + words + text.slice(place);
};
