// SPDX-License-Identifier: AGPL-3.0-or-later
// What to say when something was refused or couldn't be read.
import { ApiError } from "../../api/client";
import { troubleOf } from "../../app/problems";
import { NotPrinted } from "../../app/sheets/usePrintSheets";
import { NotTaken } from "./docx/zip";

export function wordsFor(error: unknown): string {
  if (error instanceof NotPrinted || error instanceof NotTaken) return error.message;
  const { title, text } = troubleOf(error);
  return [title, text]
    .map((one) => one.replace(/\.$/, ""))
    .filter(Boolean)
    .join(". ")
    .concat(".");
}
export const codeOf = (error: unknown): string => (error instanceof ApiError ? error.code : "");

/** A file's name as every computer takes it. */
export const fileName = (text: string, extension: string): string =>
  `${
    text
      // biome-ignore lint/suspicious/noControlCharactersInRegex: just those are meant
      .replace(/[\\/:*?"<>|\u0000-\u001f]/g, " ")
      .replace(/\s+/g, " ")
      .replace(/^[\s.]+|[\s.]+$/g, "")
      .slice(0, 80) || "Letter"
  }${extension}`;

/** Gives the browser a file to keep. */
export function give(file: Blob, name: string): void {
  const address = URL.createObjectURL(file);
  const link = document.createElement("a");
  link.href = address;
  link.download = name;
  link.click();
  // The browser reads it a moment later.
  setTimeout(() => URL.revokeObjectURL(address), 10_000);
}

const hex = (bytes: ArrayBuffer) =>
  Array.from(new Uint8Array(bytes), (one) => one.toString(16).padStart(2, "0")).join("");
/** A file for the API: `about` in a part of its own, with the sum of the file and a key that stays the same for it. */
export async function fileForm(part: string, about: object, file: Blob, name: string): Promise<FormData> {
  const Sha256 = hex(await crypto.subtle.digest("SHA-256", await file.arrayBuffer()));
  const form = new FormData();
  const all = { ...about, FileKey: crypto.randomUUID(), Sha256 };
  form.append(part, new Blob([JSON.stringify(all)], { type: "application/json" }));
  form.append("File", file, name);
  return form;
}
