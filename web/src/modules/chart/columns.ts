// SPDX-License-Identifier: AGPL-3.0-or-later
// The columns of the progress notes: those of the chart view, with its names, widths and order, or the usual ones.
import { shortDate } from "../../ui/dates";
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
  Th: { width: 27, text: (line) => line.tooth, isUsual: true, isShort: true },
  Surf: { width: 46, text: (line) => line.surfaces, isUsual: true, isShort: true },
  Dx: { width: 28, text: (line) => line.diagnosis, isUsual: true },
  Description: { width: 197, text: (line) => line.description.replaceAll("\n", " · "), isUsual: true, isShort: true },
  Stat: { width: 50, least: 50, isWrapped: true, text: (line) => line.status, isUsual: true, isShort: true },
  Prov: { width: 66, least: 66, isWrapped: true, text: (line) => line.provider, isUsual: true },
  Amount: {
    width: 54,
    align: "right",
    text: (line) => line.amount,
    sortBy: (line) => readMoney(line.amount).value,
    isUsual: true,
  },
  "Proc Code": { width: 64, align: "center", text: (line) => line.code, isUsual: true },
  User: { width: 66, least: 62, isWrapped: true, text: (line) => line.user, isUsual: true },
  Signed: { width: 62, isWrapped: true, text: (line) => line.signed, isUsual: true },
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

/** `isNarrow`: only the most important ones show; the others can still be asked for at the head of the list. */
export function columnsOf(view: ChartView | undefined, lists: Lists, isNarrow = false): readonly Column<Line>[] {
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
      ...(one.align && { align: one.align }),
      ...(one.sortBy && { sortBy: one.sortBy }),
      ...(isDescription && { grow: 1 }),
      ...((isDescription || one.isWrapped) && { isWrapped: true }),
      ...(isNarrow && !one.isShort && { isExtra: true }),
    };
  });
}

/** All columns that one may choose, by their old names. Those for clinics only where the practice has clinics. */
export const columnsOffered = (lists: Lists): readonly string[] =>
  Object.keys(known).filter((name) => !name.startsWith("Clinic") || lists.hasClinics);
