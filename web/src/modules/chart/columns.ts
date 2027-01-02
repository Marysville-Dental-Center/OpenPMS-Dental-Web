// SPDX-License-Identifier: AGPL-3.0-or-later
// The columns of the progress notes: those of the chart view, with its names, widths and order, or the usual ones.
import { createElement } from "react";
import { type Day, shortDate } from "../../ui/dates";
import type { Column } from "../../ui/grid/arrange";
import { readMoney } from "../../ui/money";
import type { ChartView, Lists } from "./lists";
import type { Line } from "./rows";

interface Known {
  width: number;
  text: (line: Line) => string;
  align?: "center" | "right";
  sortBy?: (line: Line) => string | number | null;
  isUsual?: boolean;
  /** Narrower than this its usual text is cut, whatever a chart view says: the Windows app writes 1/5/2026, and here it is 01/05/2026. */
  least?: number;
  /** So narrow it may become where there is little room, before the list scrolls sideways. */
  tight?: number;
  /** Two words go on in the next line. */
  isWrapped?: boolean;
  /** Stays when there is little room. */
  isShort?: boolean;
}

/** By their names in the Windows app. */
const known: Readonly<Record<string, Known>> = {
  Date: {
    width: 72,
    least: 72,
    text: (line) => shortDate(line.day),
    sortBy: (line) => line.day,
    isUsual: true,
    isShort: true,
  },
  Time: { width: 42, text: (line) => line.time, sortBy: (line) => line.row.Time ?? null },
  Th: { width: 27, tight: 24, text: (line) => line.tooth, isUsual: true, isShort: true },
  Surf: { width: 46, tight: 40, text: (line) => line.surfaces, isUsual: true, isShort: true },
  Dx: { width: 28, tight: 24, text: (line) => line.diagnosis, isUsual: true },
  Description: { width: 197, text: (line) => line.description.replaceAll("\n", " · "), isUsual: true, isShort: true },
  Stat: { width: 50, tight: 38, least: 50, isWrapped: true, text: (line) => line.status, isUsual: true, isShort: true },
  Prov: { width: 66, tight: 60, least: 66, isWrapped: true, text: (line) => line.provider, isUsual: true },
  Amount: {
    width: 54,
    tight: 48,
    align: "right",
    text: (line) => line.amount,
    sortBy: (line) => readMoney(line.amount).value,
    isUsual: true,
  },
  "Proc Code": { width: 64, tight: 50, align: "center", text: (line) => line.code, isUsual: true },
  User: { width: 66, tight: 62, least: 62, isWrapped: true, text: (line) => line.user, isUsual: true },
  Signed: { width: 62, tight: 44, isWrapped: true, text: (line) => line.signed, isUsual: true },
  Priority: { width: 48, text: (line) => line.priority },
  "Date TP": {
    width: 72,
    least: 72,
    text: (line) => line.dateTP,
    sortBy: (line) => line.row.Procedure?.DateTP ?? null,
  },
  "Date Entry": {
    width: 72,
    least: 72,
    text: (line) => line.dateEntry,
    sortBy: (line) => line.row.Procedure?.DateEntryC ?? null,
  },
  Prognosis: { width: 62, text: (line) => line.prognosis },
  Length: { width: 45, text: (line) => line.length },
  "End Time": { width: 52, text: (line) => line.timeEnd },
  Quadrant: { width: 52, text: (line) => line.quadrant },
  Abbr: { width: 50, text: (line) => line.abbreviation },
  Locked: { width: 50, text: (line) => line.locked },
  "HL7 Sent": { width: 60, text: (line) => line.sentByHL7 },
  Attachment: { width: 74, text: (line) => line.attachment },
  Clinic: { width: 90, text: (line) => line.clinic },
  ClinicDesc: { width: 100, text: (line) => line.clinicName },
};

/** The widths are those of the Windows app, whose letters are smaller and stand nearer to the lines. */
const roomy = (width: number): number => Math.round(width * 1.05 + 6);

/**
 * What is of this visit is found at once among the rows of years: the word and not only a color. Its date stays what is copied, found by typing and printed.
 */
const ofToday = (today: Day): Partial<Column<Line>> => ({
  show: ({ day }) => (day === today ? createElement("strong", null, "Today") : shortDate(day)),
  hint: ({ day }) => (day === today ? shortDate(day) : undefined),
});

/** `isNarrow`: only the most important ones show; the others can still be asked for at the head of the list. */
export function columnsOf(
  view: ChartView | undefined,
  lists: Lists,
  isNarrow = false,
  today?: Day,
): readonly Column<Line>[] {
  const own = view ? lists.fields.filter((field) => field.ChartViewNum === view.ChartViewNum) : [];
  const fields =
    own.length > 0
      ? own
      : Object.entries(known)
          .filter(([, one]) => one.isUsual)
          .map(([InternalName]) => ({ InternalName, Description: "", ColumnWidth: 0 }));
  return fields.map(({ InternalName, Description, ColumnWidth }) => {
    // A column that the page doesn't know stays, empty, as in the Windows app.
    const one = known[InternalName] ?? { width: 60, text: () => "" };
    const isDescription = InternalName === "Description";
    return {
      id: InternalName,
      head: Description || InternalName,
      width: isDescription ? 140 : roomy(Math.max(ColumnWidth || one.width, one.least ?? 0)),
      text: one.text,
      ...(InternalName === "Date" && today && ofToday(today)),
      ...(one.align && { align: one.align }),
      ...(one.sortBy && { sortBy: one.sortBy }),
      ...(isDescription && { grow: 1 }),
      ...((isDescription || one.isWrapped) && { isWrapped: true }),
      ...(isNarrow && !one.isShort && { isExtra: true }),
    };
  });
}

/** The columns on paper: all of the view, also those that the screen has no room for, with the widths of the Windows app. */
export function onPaper(
  view: ChartView | undefined,
  lists: Lists,
): readonly { name: string; head: string; width: number; text: (line: Line) => string }[] {
  const fields = lists.fields.filter((field) => view && field.ChartViewNum === view.ChartViewNum);
  const widths = new Map(fields.map(({ InternalName, ColumnWidth }) => [InternalName, ColumnWidth]));
  return columnsOf(view, lists).map(({ id, head, text }) => {
    const one = known[id];
    return { name: id, head, text, width: Math.max(widths.get(id) || (one?.width ?? 60), one?.least ?? 0) };
  });
}

/** For the arrow of a group note and the bar at the side. */
const besides = 48;
/** The description has to say something. */
const leastDescription = 104;

/**
 * For a list of this width, in pixels at the usual text size of a list: the columns grow narrower together as far as they may, with a little room
 * to spare, as letters aren't equally wide everywhere. A chart view that has too many for that scrolls sideways.
 */
export function fitted(columns: readonly Column<Line>[], width: number): readonly Column<Line>[] {
  const shown = columns.filter((one) => !one.isExtra);
  const leastOf = ({ id, width: own }: Column<Line>) =>
    Math.min(own, id === "Description" ? leastDescription : roomy(known[id]?.tight ?? known[id]?.least ?? own));
  const sum = (of: (one: Column<Line>) => number) => shown.reduce((all, one) => all + of(one), 0);
  const over = sum((one) => one.width) + besides - width * 0.96;
  const most = sum((one) => one.width - leastOf(one));
  if (width <= 0 || over <= 0 || most <= 0) return columns;
  const share = Math.min(1, over / most);
  return columns.map((one) => ({ ...one, width: Math.floor(one.width - (one.width - leastOf(one)) * share) }));
}

/** All columns that one may choose, by their old names. Those for clinics only where the practice has clinics. */
export const columnsOffered = (lists: Lists): readonly string[] =>
  Object.keys(known).filter((name) => !name.startsWith("Clinic") || lists.hasClinics);
