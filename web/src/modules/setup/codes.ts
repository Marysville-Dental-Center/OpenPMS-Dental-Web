// SPDX-License-Identifier: AGPL-3.0-or-later
// Procedure codes as settings have them: in one text, apart by commas.
import type { ListRows } from "../../app/lists";

export type Code = ListRows["ProcedureCodes"];

export const codesIn = (text: string): readonly string[] => text.split(",").filter(Boolean);
export const codesTo = (codes: readonly string[]): string => codes.join(",");

export const codeOf = (codes: readonly Code[], code: string): Code | undefined =>
  codes.find(({ ProcCode }) => ProcCode.toLowerCase() === code.trim().toLowerCase());

/** In the words that the practice uses, for those who look. */
export const codeWords = (codes: readonly Code[], code: string): string => {
  const found = codeOf(codes, code);
  return found ? `${found.ProcCode} ${found.LaymanTerm || found.Descript}` : `${code} (missing code)`;
};

const most = 8;

/** By the beginning of the code, then by words. */
export function findCodes(codes: readonly Code[], typed: string): readonly Code[] {
  const sought = typed.trim().toLowerCase();
  if (!sought) return [];
  const starts = codes.filter(({ ProcCode }) => ProcCode.toLowerCase().startsWith(sought));
  const words = codes.filter(
    (one) =>
      !starts.includes(one) && `${one.ProcCode} ${one.Descript} ${one.LaymanTerm}`.toLowerCase().includes(sought),
  );
  return [...starts, ...words].slice(0, most);
}

/** With one more code at the end, unless it is there. */
export function withCode(codes: string, code: string): string {
  const entries = codes.split(",").filter((one) => one.trim());
  return entries.some((one) => one.trim().toLowerCase() === code.toLowerCase()) ? codes : [...entries, code].join(",");
}
