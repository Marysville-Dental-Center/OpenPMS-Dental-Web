// SPDX-License-Identifier: AGPL-3.0-or-later
// The Task Search page: its fields, what is refused, and the words that are marked in what was found (FormTaskSearch.cs).
import type { Schemas } from "../../api/types";
import type { Day } from "../../ui/dates";

export interface Sought {
  including: string;
  excluding: string;
  user: number | null;
  priority: number | null;
  list: string;
  patient: number | null;
  /** Several apart by commas. */
  numbers: string;
  createdFrom: Day | null;
  createdTo: Day | null;
  completedFrom: Day | null;
  completedTo: Day | null;
  withCompleted: boolean;
  withNotes: boolean;
  withAttachments: boolean;
  isLimited: boolean;
}

export const nothingSought: Sought = {
  including: "",
  excluding: "",
  user: null,
  priority: null,
  list: "",
  patient: null,
  numbers: "",
  createdFrom: null,
  createdTo: null,
  completedFrom: null,
  completedTo: null,
  withCompleted: true,
  withNotes: true,
  withAttachments: false,
  isLimited: true,
};

/** As it is usual, and without the limit as many as the API gives at once. */
const few = 50;
const many = 1000;

const numbersIn = (text: string): readonly string[] =>
  text
    .split(",")
    .map((one) => one.trim())
    .filter(Boolean);

export const searchFault = ({ numbers }: Pick<Sought, "numbers">): string | null =>
  numbersIn(numbers).every((one) => /^[1-9]\d{0,15}$/.test(one)) ? null : "Invalid Task Num format.";

export function searchBody(sought: Sought, Offset = 0): Schemas["TaskSearch"] {
  const numbers = numbersIn(sought.numbers).map(Number);
  return {
    ...(sought.including.trim() && { Including: sought.including.trim() }),
    ...(sought.excluding.trim() && { Excluding: sought.excluding.trim() }),
    ...(sought.list.trim() && { TaskListName: sought.list.trim() }),
    ...(numbers.length > 0 && { TaskNums: numbers }),
    ...(sought.user && { UserNum: sought.user }),
    ...(sought.priority && { PriorityDefNum: sought.priority }),
    ...(sought.patient && { PatNum: sought.patient }),
    ...(sought.createdFrom && { DateCreatedStart: sought.createdFrom }),
    ...(sought.createdTo && { DateCreatedEnd: sought.createdTo }),
    ...(sought.completedFrom && { DateCompletedStart: sought.completedFrom }),
    ...(sought.completedTo && { DateCompletedEnd: sought.completedTo }),
    IncludeDone: sought.withCompleted,
    IncludeNotes: sought.withNotes,
    IncludeAttachments: sought.withAttachments,
    Offset,
    Limit: sought.isLimited ? few : many,
  };
}

/** Words are apart by blanks; what stands between quotation marks is one. */
export const wordsIn = (text: string): readonly string[] =>
  [...text.matchAll(/"([^"]+)"|[^\s"]+/g)].map(([all, quoted]) => quoted ?? all);

export interface Piece {
  /** Where it begins in the text. */
  at: number;
  text: string;
  isFound: boolean;
}

/** The text in pieces, so that the page can underline what was sought. */
export function marked(text: string, including: string): readonly Piece[] {
  const words = [...wordsIn(including)].sort((one, other) => other.length - one.length);
  if (words.length === 0) return text ? [{ at: 0, text, isFound: false }] : [];
  const any = new RegExp(words.map((one) => one.replace(/[\\^$.*+?()[\]{}|]/g, "\\$&")).join("|"), "gi");
  const pieces: Piece[] = [];
  let from = 0;
  for (const { 0: found, index } of text.matchAll(any)) {
    if (index > from) pieces.push({ at: from, text: text.slice(from, index), isFound: false });
    pieces.push({ at: index, text: found, isFound: true });
    from = index + found.length;
  }
  if (from < text.length) pieces.push({ at: from, text: text.slice(from), isFound: false });
  return pieces;
}

/** The program copies a task's number like this. Whoever opens the search with it on the clipboard means that task. */
export const taskOnClipboard = (text: string): number | null => {
  const number = /^\s*TaskNum:\s*(\d{1,16})\s*$/i.exec(text)?.[1];
  return number ? Number(number) || null : null;
};
