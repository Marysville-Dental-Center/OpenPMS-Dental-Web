// SPDX-License-Identifier: AGPL-3.0-or-later
// Auto notes as one sets them up: the tree of them, how one will read, prompts, and the file (FormAutoNotes.cs, FormAutoNoteEdit.cs,
// FormAutoNoteControlEdit.cs). What a prompt is, app/autoNotes.ts says.
import type { Operations } from "../../../api/types";
import { type Book, listed } from "../../../app/autoNotes";
import type { ListRows } from "../../../app/lists";

export type AutoNote = ListRows["AutoNotes"];
export type Control = ListRows["AutoNoteControls"];
type Def = ListRows["Defs"];

export interface Folder {
  key: number;
  name: string;
  folders: readonly Folder[];
  notes: readonly AutoNote[];
}

/** The categories within each other, and last the notes without one. Empty ones show only while one doesn't search. */
export function treeOf(notes: readonly AutoNote[], defs: readonly Def[], typed: string): Folder {
  const words = typed.toLowerCase().split(/\s+/).filter(Boolean);
  const order = new Map(listed(notes, defs).map(({ value }, at) => [value, at]));
  const some = notes
    .filter(({ AutoNoteName }) => words.every((word) => AutoNoteName.toLowerCase().includes(word)))
    .toSorted((one, other) => (order.get(one.AutoNoteNum) ?? 0) - (order.get(other.AutoNoteNum) ?? 0));
  const all = defs
    .filter(({ Category, IsHidden }) => Category === "AutoNoteCats" && !IsHidden)
    .toSorted((one, other) => one.ItemOrder - other.ItemOrder);
  const isThere = (key: string) => all.some(({ DefNum }) => String(DefNum) === key);
  const seen = new Set<number>();
  const folderOf = (def: Def): Folder[] => {
    // One that lies in itself would never end.
    if (seen.has(def.DefNum)) return [];
    seen.add(def.DefNum);
    const folders = all.filter(({ ItemValue }) => ItemValue === String(def.DefNum)).flatMap(folderOf);
    const own = some.filter(({ Category }) => Category === def.DefNum);
    if (words.length > 0 && folders.length === 0 && own.length === 0) return [];
    return [{ key: def.DefNum, name: def.ItemName, folders, notes: own }];
  };
  const folders = all.filter(({ ItemValue }) => !isThere(ItemValue)).flatMap(folderOf);
  return { key: 0, name: "", folders, notes: some.filter(({ Category }) => !Category || !seen.has(Category)) };
}

export const notesIn = ({ folders, notes }: Folder): readonly AutoNote[] => [...folders.flatMap(notesIn), ...notes];

/** Every category with those above it: "Crowns / Large ones". */
export function foldersOf(defs: readonly Def[]): readonly { value: number; text: string }[] {
  const walk = ({ folders }: Folder, above: string): { value: number; text: string }[] =>
    folders.flatMap((one) => [{ value: one.key, text: above + one.name }, ...walk(one, `${above}${one.name} / `)]);
  return walk(treeOf([], defs, ""), "");
}

// ---- The text ------------------------------------------------------------------------------------------------------------------------

export const builtIn = "Completed Procedures";
export const promptText = (name: string): string => `[Prompt:"${name}"]`;
const prompts = /\[Prompt:"([^"]*)"\]/g;

export const promptsIn = (text: string): readonly string[] => [
  ...new Set([...text.matchAll(prompts)].map(([, name = ""]) => name)),
];

export interface Piece {
  text: string;
  /** What stands in the place of a prompt: its usual answer, or its name when nobody knows one. */
  kind: "text" | "answer" | "missing";
}

/** The first line of an answer that brings in another note: "Large one : {Large}". */
const nested = /^(.*) : \{(.*)\}$/;
const deepest = 5;

/** How the note will read, with the first answer of each prompt. */
export function sampleOf(text: string, book: Book, depth = 0): readonly Piece[] {
  const pieces: Piece[] = [];
  let from = 0;
  for (const found of text.matchAll(prompts)) {
    const [whole, name = ""] = found;
    if (found.index > from) pieces.push({ text: text.slice(from, found.index), kind: "text" });
    from = found.index + whole.length;
    const prompt = book.prompt(name);
    if (!prompt) {
      pieces.push({ text: name === builtIn ? "#3-MO-EX001" : name, kind: name === builtIn ? "answer" : "missing" });
      continue;
    }
    const first = prompt.kind === "MultiResponse" ? prompt.options.slice(0, 2).join(", ") : prompt.options[0];
    const other = nested.exec(first ?? "");
    const inner = other && depth < deepest ? book.textOf(other[2] ?? "") : undefined;
    if (inner !== undefined) pieces.push(...sampleOf(inner, book, depth + 1));
    else pieces.push({ text: (prompt.kind === "Text" ? prompt.usual : first) || `(${name})`, kind: "answer" });
  }
  if (from < text.length) pieces.push({ text: text.slice(from), kind: "text" });
  return pieces;
}

// ---- A prompt ------------------------------------------------------------------------------------------------------------------------

export const kinds = ["Text", "OneResponse", "MultiResponse"] as const;

export interface PromptDraft {
  Descript: string;
  ControlType: string;
  ControlLabel: string;
  /** The usual text. */
  usual: string;
  responses: readonly string[];
}

const linesIn = (text: string) => text.replaceAll(/\r\n?/g, "\n").split("\n");
export const promptDraftOf = (control: Control | undefined): PromptDraft => {
  const { Descript = "", ControlType = "Text", ControlLabel = "", ControlOptions = "" } = control ?? {};
  const isText = ControlType === "Text";
  return {
    Descript,
    ControlType,
    ControlLabel,
    usual: isText ? ControlOptions : "",
    responses: isText ? [] : linesIn(ControlOptions).filter(Boolean),
  };
};
export const controlOf = ({ Descript, ControlType, ControlLabel, usual, responses }: PromptDraft) => ({
  Descript,
  ControlType,
  ControlLabel,
  // Lines as the Windows app has them.
  ControlOptions: ControlType === "Text" ? usual.replaceAll(/\r?\n/g, "\r\n") : responses.join("\r\n"),
});

export function promptFault({ Descript, ControlType }: PromptDraft, before: string | null): string | null {
  if (!Descript || !ControlType) return "Please make sure that the Description and Type are not blank";
  if (!/^[a-zA-Z_0-9 ]*$/.test(Descript))
    return "The description can only contain letters, numbers, underscore, and space.";
  const isBuiltIn = (name: string | null) => name?.toLowerCase() === builtIn.toLowerCase();
  return isBuiltIn(Descript) && !isBuiltIn(before) ? "Completed Procedures is a built-in prompt." : null;
}

/** An answer that brings in another auto note. */
export const answerWith = (answer: string, note: string): string => `${answer} : {${note}}`;

// ---- The file ------------------------------------------------------------------------------------------------------------------------

type Transfer = Operations["importAutoNotes"]["Body"];

/** The notes, and the prompts that are asked for in them. */
export function toFile(notes: readonly AutoNote[], controls: readonly Control[]): string {
  const names = new Set(notes.flatMap(({ MainText }) => promptsIn(MainText)));
  const file: Transfer = {
    AutoNotes: notes.map(({ AutoNoteName, MainText }) => ({ AutoNoteName, MainText })),
    AutoNoteControls: controls
      .filter(({ Descript }) => names.has(Descript))
      .map(({ ControlLabel, ControlOptions, ControlType, Descript }) => ({
        ControlLabel,
        ControlOptions,
        ControlType,
        Descript,
      })),
  };
  return JSON.stringify(file);
}

const text = (value: unknown) => (typeof value === "string" ? value : "");
const rowsIn = (value: unknown): Record<string, unknown>[] | null =>
  Array.isArray(value) && value.every((one) => one !== null && typeof one === "object") ? value : null;

/** Nothing when Export didn't write it. */
export function fromFile(content: string): Transfer | null {
  let read: Record<string, unknown> | null;
  try {
    read = JSON.parse(content);
  } catch {
    return null;
  }
  const notes = rowsIn(read?.AutoNotes);
  const controls = rowsIn(read?.AutoNoteControls);
  if (!notes || !controls) return null;
  return {
    AutoNotes: notes.map((one) => ({ AutoNoteName: text(one.AutoNoteName), MainText: text(one.MainText) })),
    AutoNoteControls: controls.map((one) => ({
      Descript: text(one.Descript),
      ControlType: text(one.ControlType),
      ControlLabel: text(one.ControlLabel),
      ControlOptions: text(one.ControlOptions),
    })),
  };
}
