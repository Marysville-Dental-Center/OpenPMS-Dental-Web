// SPDX-License-Identifier: AGPL-3.0-or-later
// What the panel of a row says about it.
import { shortDate } from "../../ui/dates";
import type { Line } from "./rows";

const names: Readonly<Record<string, string>> = {
  Appointment: "Appointment",
  ChartLetter: "Chart Letter",
  Commlog: "Commlog",
  EForm: "eForm",
  Email: "E-mail",
  LabCase: "Lab Case",
  Procedure: "Procedure",
  Questionnaire: "Questionnaire",
  Rx: "Prescription",
  Sheet: "Sheet",
  Task: "Task",
};

export const kindOf = ({ row, isGroupNote }: Line): string =>
  isGroupNote ? "Group Note" : (names[row.ObjectType] ?? row.ObjectType);

/** The day, and in one line what it is. */
export const headOf = (line: Line): string =>
  `${shortDate(line.day)} ${line.isGroupNote ? "" : line.description.split("\n", 1)[0]}`.trim();

const labels = [
  ["tooth", "Tooth"],
  ["surfaces", "Surfaces"],
  ["quadrant", "Quadrant"],
  ["status", "Status"],
  ["diagnosis", "Diagnosis"],
  ["priority", "Priority"],
  ["prognosis", "Prognosis"],
  ["provider", "Provider"],
  ["amount", "Amount"],
  ["code", "Code"],
  ["time", "Time"],
  ["timeEnd", "End time"],
  ["length", "Length"],
  ["dateTP", "Date TP"],
  ["dateEntry", "Date of entry"],
  ["user", "User"],
  ["signed", "Signed"],
  ["clinicName", "Clinic"],
] as const satisfies readonly (readonly [keyof Line, string])[];

/** Name and value, without what is empty. */
export const factsOfLine = (line: Line): readonly (readonly [name: string, value: string])[] =>
  labels.flatMap(([key, name]) => (line[key] ? [[name, line[key]] as const] : []));

/** What the list has no room for: a description of several lines. That of a procedure has one. */
export const longText = ({ row, description }: Line): string | undefined =>
  !row.Procedure && description.includes("\n") ? description : undefined;

/** The whole text. Of an automatic commlog the list has only the beginning. */
export const wholeNote = ({ row, note }: Line): string => (row.ObjectType === "Commlog" ? (row.Note ?? "") : note);

/** The procedures of a group note, as far as they are there. */
export const groupOf = ({ row }: Line, lines: ReadonlyMap<string, Line>): readonly Line[] =>
  (row.Procedure?.GroupProcNums ?? []).flatMap((number) => lines.get(`Procedure ${number}`) ?? []);
