// SPDX-License-Identifier: AGPL-3.0-or-later
// A report file of a clearinghouse: what kind it is, whether it can be imported here, and what came of it. The server reads and judges it once more.
import { ApiError } from "../../../api/client";
import type { Operations } from "../../../api/types";

/** What the server takes of one report, in the bytes of its text. */
export const mostBytes = 15 * 1024 * 1024;
/** And what the web server takes of the whole request. */
const mostSent = 16 * 1024 * 1024;

export interface Report {
  /** What it is, in a few words. */
  kind: string;
  isEra: boolean;
  /** The server files such a one each time, and knows only X12 files again. */
  isText: boolean;
  /** The line that ends each X12 file isn't there. */
  isCut: boolean;
}

const kinds: Readonly<Record<string, string>> = {
  "835": "ERA (835)",
  "277": "Claim status (277)",
  "999": "Acknowledgment (999)",
  "997": "Acknowledgment (997)",
};
const inWords = (list: readonly string[]) => new Intl.ListFormat("en-US").format(list);

/** Goes by what is in the file and not by its name. */
export function readReport(text: string): Report | { fault: string } {
  if (!text.trim()) return { fault: "There is nothing in it." };
  // A PDF, a picture, a ZIP file, or a text of two bytes for each letter.
  if (text.includes("\0") || text.startsWith("%PDF") || text.startsWith("PK\u0003"))
    return { fault: "This is no text file." };
  const isX12 = text.startsWith("ISA") && text.length > 106;
  if (!isX12) return { kind: "Text report", isEra: false, isText: true, isCut: false };
  // The third letter after the name separates the parts, and the 106th letter of the file ends a line.
  const [part, end] = [text.charAt(3), text.charAt(105)];
  const lines = text.split(end).map((line) => line.trimStart().split(part));
  const codes = [...new Set(lines.flatMap(([name, code]) => (name === "ST" && code ? [code] : [])))];
  const isCut = !lines.some(([name]) => name === "IEA");
  if (codes.length === 0)
    return lines.some(([name]) => name === "TA1")
      ? { kind: "Acknowledgment (TA1)", isEra: false, isText: false, isCut }
      : { kind: "X12 file without a report that is known here", isEra: false, isText: false, isCut };
  return {
    kind: inWords(codes.map((code) => kinds[code] ?? `X12 file (${code})`)),
    isEra: codes.includes("835"),
    isText: false,
    isCut,
  };
}

/** What goes out is as large as the text and its marks: each quotation mark and each new line takes two bytes. */
export const isTooLarge = (body: object): boolean => new Blob([JSON.stringify(body)]).size > mostSent;
export const tooLarge = "It is larger than 15 MB, which is the most that the server takes of one report.";

/**
 * What is sent. `TakeIncomplete`: somebody wants to see a file that isn't whole. With the server after 1.0.0, and only where it lists the
 * feature `IncompleteReports` at `/claims`, as an earlier one refuses it. This type goes when the specification on main has the member.
 */
export type ToImport = Operations["importLegacyReport"]["Body"] & { TakeIncomplete?: true };

/** What the server says is missing of a file that isn't whole. Nothing for any other fault. */
export function missingOf(error: unknown): string | undefined {
  if (!(error instanceof ApiError) || error.code !== "report_unreadable") return undefined;
  const { errors = [], detail, title } = error.problem;
  return errors.some(({ field, code }) => field === "MessageText" && code === "incomplete")
    ? (detail ?? title)
    : undefined;
}

export type Imported = Operations["importLegacyReport"]["Answer"];

const count = (number: number, one: string) => `${number} ${one}${number === 1 ? "" : "s"}`;

/** What came of it, one line each. */
export function outcomeOf({ Etype, AlreadyImported, SettledSendNums, Eras }: Imported): readonly string[] {
  // An ERA that is gone comes without a status.
  const gone = Eras.filter(({ Status }) => Status === undefined).length;
  if (AlreadyImported)
    return [
      "This file was imported before. Nothing was filed or posted now.",
      ...(Etype === "ERA_835" && gone > 0
        ? [
            `${Eras.length === 1 ? "Its ERA was" : `${gone} of its ${Eras.length} ERAs were`} deleted since. The same file can't bring it back.`,
          ]
        : []),
    ];
  const posted = Eras.reduce((sum, one) => sum + one.Posted.length, 0);
  const left = Eras.reduce((sum, one) => sum + one.Left.length, 0);
  return [
    Etype === "ERA_835" ? `Imported: ${count(Eras.length, "ERA")}.` : "Imported. It stands in the history.",
    ...(posted > 0 ? [`${count(posted, "claim")} posted automatically.`] : []),
    ...(left > 0 ? [`${count(left, "claim")} left for staff.`] : []),
    ...(Etype === "ERA_835" && posted + left === 0 ? ["Nothing is posted yet. Open the ERA to enter it."] : []),
    ...(SettledSendNums.length > 0
      ? [`It shows that ${count(SettledSendNums.length, "send")} went out, which was not known.`]
      : []),
  ];
}

/** Why there is nothing to import here, or nothing. */
export const importOff = (owner: { LegacyProgram: boolean; SendingOnly?: boolean } | undefined): string | undefined => {
  if (!owner) return "It is being looked up who sends the claims.";
  if (!owner.LegacyProgram) return "The server sends the claims, and fetches their reports by itself.";
  return owner.SendingOnly ? undefined : "The Windows app keeps the claims here, and imports their reports.";
};
