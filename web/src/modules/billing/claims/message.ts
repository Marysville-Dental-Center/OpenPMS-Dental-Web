// SPDX-License-Identifier: AGPL-3.0-or-later
// A message that a clearinghouse or a payer sent, or that went to them: how it is shown and printed, and its notes.
import type { Schemas } from "../../../api/types";

type Message = Schemas["EtransWithText"];

const signIn =
  /(?<![A-Za-z0-9])ISA(?<sep>[^A-Za-z0-9\s])([^\r\n]{2})\k<sep>([^\r\n]{10})\k<sep>([^\r\n]{2})\k<sep>([^\r\n]{10})(?=\k<sep>)/g;
const escaped = (text: string): string => text.replace(/[\\^$.*+?()[\]{}|\-/]/g, "\\$&");
const hidden = (text: string): string => text.replace(/\S/g, "x");

/**
 * The name and the password that open a file of the insurance format are nobody's to read. All else stays as the server gives it, which has masked
 * birth dates and Social Security numbers by the rights of whoever reads.
 */
export function withoutSignIn(text: string): string {
  const first = [...text.matchAll(signIn)][0];
  const separator = first?.groups?.sep;
  if (!first || !separator) return text;
  // Such a line has 106 characters, and the last one ends every line of the file.
  const last = text[first.index + 105];
  const end = last && !/[\p{L}\p{N}]/u.test(last) && last !== separator ? last : "~";
  const sep = escaped(separator);
  const line = new RegExp(`((?<![A-Za-z0-9])REF${sep}4A${sep})([^${sep}${escaped(end)}]*)`, "g");
  return text
    .replace(signIn, (_, by: string, kind: string, name: string, other: string, password: string) =>
      ["ISA", kind, hidden(name), other, hidden(password)].join(by),
    )
    .replace(line, (_, before: string, value: string) => before + hidden(value));
}

/** The pages of a print, each with its lines. A form feed begins a page. */
export const pagesOf = (text: string): string[][] =>
  withoutSignIn(text)
    .split("\f")
    .map((page) => page.split(/\r\n|\r|\n/));

export interface Notes {
  message: string;
  /** Of the answer to it. Nothing when none came. */
  ack?: string;
}
export interface NoteSave {
  EtransNum: number;
  Note: string;
  etag: string;
}

type Stored = Pick<Message, "EtransNum" | "Note" | "ETag">;

/** Each note is saved by itself, and only when somebody changed it. */
export function notesToSave(
  { Etrans, Ack }: { Etrans: Stored; Ack: Stored | null },
  { message, ack }: { [Which in keyof Notes]?: Notes[Which] | undefined },
): NoteSave[] {
  const change = (row: Stored | null, note: string | undefined): NoteSave[] =>
    row?.EtransNum !== undefined && note !== undefined && note !== (row.Note ?? "")
      ? [{ EtransNum: row.EtransNum, Note: note, etag: row.ETag }]
      : [];
  return [...change(Etrans, message), ...change(Ack, ack)];
}

/** A print leaves its mark in the note. */
export const printedNote = (note: string): string => `Printed${note}`;
