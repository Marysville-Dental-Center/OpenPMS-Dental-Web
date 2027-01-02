// SPDX-License-Identifier: AGPL-3.0-or-later
// The Communications Log (docs/pages/account.md, 1.5): which rows show and what stands in them.
import type { Schemas } from "../../api/types";
import { fromArgb } from "../../ui/colors";
import type { Column } from "../../ui/grid/arrange";
import type { Lists } from "./lists";
import { date, type People, withLines } from "./words";

export type CommRow = Schemas["AccountCommRow"];

export interface CommInputs {
  lists: Lists;
  people: People;
  PatNum: number;
  /** The whole family is chosen. */
  isFamily: boolean;
}

/** What a commlog type can stand for. Of another type, or none, a commlog counts as written by hand. */
const automated = new Set(["APPT", "FIN", "RECALL", "MISC", "TEXT", "ODHQ", "REACT", "FHIR"]);

export function isAutomated({ Type, CommType, CommSource }: CommRow, lists: Lists): boolean {
  if (Type !== "Commlog") return false;
  const kind = lists.find("Defs", "DefNum", CommType)?.ItemValue.toUpperCase() ?? "";
  return automated.has(kind) && (kind === "FHIR" || (CommSource ?? "User") !== "User");
}

export const commKey = ({ Type, Number: number }: CommRow): string => `${Type} ${number}`;

export function commShown(
  rows: readonly CommRow[],
  { lists, PatNum, isFamily }: CommInputs,
  { ofFamily, ofAutomation }: { ofFamily: boolean; ofAutomation: boolean },
): readonly CommRow[] {
  return rows.filter(
    (row) =>
      (isFamily || ofFamily || row.PatNum === PatNum || row.Type === "Questionnaire") &&
      (ofAutomation || !isAutomated(row, lists)) &&
      !row.HideIn?.includes("AccountCommLog"),
  );
}

/** "2:05p". Blank at midnight, which stands for no time. */
export function timeShown(time: string | null): string {
  const [, hours, minutes] = /T(\d\d):(\d\d)/.exec(time ?? "") ?? [];
  if (!hours || (hours === "00" && minutes === "00")) return "";
  const hour = Number(hours);
  return `${hour % 12 || 12}:${minutes}${hour < 12 ? "a" : "p"}`;
}

const most = 38;
function shortened(note: string): string {
  const line = note.search(/[\r\n]/);
  if (line >= 0 && line <= most) return `${note.slice(0, line)}(...)`;
  return note.length > most ? `${note.slice(0, most)}(...)` : note;
}

export function noteShown(row: CommRow, lists: Lists): string {
  const note = row.Note ?? "";
  return `${row.IsUnsent ? "(Unsent) " : ""}${isAutomated(row, lists) ? shortened(note) : withLines(note)}`;
}

export function modeShown({ Type, Mode_ }: CommRow): string {
  if (Type === "Email") return "Email";
  return Type === "Commlog" && Mode_ && Mode_ !== "None" ? Mode_ : "";
}

export function commColumns({ lists, people, PatNum, isFamily }: CommInputs): readonly Column<CommRow>[] {
  const isNamed = (row: CommRow) => row.Type !== "Questionnaire" && (isFamily || row.PatNum !== PatNum);
  return [
    {
      id: "Date",
      head: "Date",
      width: 84,
      text: (row) => date(row.DateTime?.slice(0, 10)),
      sortBy: (row) => row.DateTime,
    },
    {
      id: "Time",
      head: "Time",
      width: 56,
      text: (row) => timeShown(row.DateTime),
      sortBy: (row) => row.DateTime?.slice(11) ?? null,
    },
    {
      id: "Name",
      head: "Name",
      width: 80,
      isWrapped: true,
      text: (row) => (isNamed(row) ? (people.get(row.PatNum)?.FName ?? "") : ""),
    },
    {
      id: "Type",
      head: "Type",
      width: 80,
      isWrapped: true,
      // A questionnaire has no words of its own, and its day can be missing too: without this its row could be empty.
      text: (row) =>
        row.Type === "Questionnaire" ? row.Type : row.Type === "Commlog" ? lists.defName(row.CommType) : "",
    },
    { id: "Mode", head: "Mode", width: 55, text: modeShown },
    { id: "Note", head: "Note", width: 180, grow: 1, isWrapped: true, text: (row) => noteShown(row, lists) },
  ];
}

/** The practice's color for the type, as a strip before the row. */
export const commStrip =
  (lists: Lists) =>
  ({ Type, CommType }: CommRow): string | undefined =>
    Type === "Commlog" ? fromArgb(lists.find("Defs", "DefNum", CommType)?.ItemColor ?? 0) : undefined;
