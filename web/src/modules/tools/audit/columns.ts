// SPDX-License-Identifier: AGPL-3.0-or-later
// The columns of the two lists: the whole audit trail, and the lines of one record.
import type { Now } from "../../../app/clock";
import { shortDate, timeText } from "../../../ui/dates";
import type { Column } from "../../../ui/grid/arrange";
import { type Line, patientText, permissionText, sourceText, textInList, userText } from "./trail";

type InPractice = (at: string) => Now;

const moment = (at: string | null): number | null => (at ? Date.parse(at) : null);

/** "12/31/2026 9:10 AM" in the practice. */
export function momentText(at: string | null, inPractice: InPractice): string {
  if (!at) return "";
  const { day, minutes } = inPractice(at);
  return `${shortDate(day)} ${timeText(minutes)}`;
}

const permission: Column<Line> = {
  id: "permission",
  head: "Permission",
  width: 120,
  grow: 1,
  isWrapped: true,
  text: ({ PermType }) => permissionText(PermType),
};

export const trailColumns = (inPractice: InPractice, isNarrow: boolean): readonly Column<Line>[] => [
  {
    id: "date",
    head: "Date",
    width: 86,
    text: ({ LogDateTime }) => (LogDateTime ? shortDate(inPractice(LogDateTime).day) : ""),
    sortBy: ({ LogDateTime }) => moment(LogDateTime),
  },
  {
    id: "time",
    head: "Time",
    width: 66,
    text: ({ LogDateTime }) => (LogDateTime ? timeText(inPractice(LogDateTime).minutes) : ""),
    sortBy: ({ LogDateTime }) => (LogDateTime ? inPractice(LogDateTime).minutes : null),
  },
  { id: "patient", head: "Patient", width: 110, grow: 1, isWrapped: true, text: patientText },
  { id: "user", head: "User", width: 80, text: userText },
  permission,
  { id: "computer", head: "Computer", width: 80, isExtra: isNarrow, text: ({ CompName }) => CompName },
  { id: "text", head: "Log Text", width: 200, grow: 4, isWrapped: true, text: textInList },
  {
    id: "source",
    head: "Log Source",
    width: 110,
    isExtra: true,
    text: ({ LogSource }) => (LogSource === "None" ? "" : sourceText(LogSource)),
  },
  {
    id: "edited",
    head: "Last Edit",
    width: 130,
    isExtra: true,
    text: ({ DateTPrevious }) => momentText(DateTPrevious, inPractice),
    sortBy: ({ DateTPrevious }) => moment(DateTPrevious),
  },
];

export const recordColumns = (inPractice: InPractice): readonly Column<Line>[] => [
  {
    id: "when",
    head: "Date Time",
    width: 130,
    text: ({ LogDateTime }) => momentText(LogDateTime, inPractice),
    sortBy: ({ LogDateTime }) => moment(LogDateTime),
  },
  // Who came in from outside has no user.
  { id: "user", head: "User", width: 80, text: (line) => userText(line) || "unknown" },
  permission,
  { id: "text", head: "Log Text", width: 200, grow: 3, isWrapped: true, text: textInList },
];

export const rowKey = ({ SecurityLogNum }: Line): number => SecurityLogNum;
