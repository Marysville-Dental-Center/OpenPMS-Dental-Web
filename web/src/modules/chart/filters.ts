// SPDX-License-Identifier: AGPL-3.0-or-later
// Which rows the boxes, dates and words let through (DoesGridProgRowPassFilter, ShouldDisplayProc and ProcStatDesired in the Windows app),
// and how the boxes work on each other. It only hides: what may be seen at all is the API's to say.
import { addDays, type Day, parts } from "../../ui/dates";
import type { ChartView, Code, Lists } from "./lists";
import { type Chart, isAutomatic, keyOf, type Line, type Procedure, type Row } from "./rows";
import { isToothId, isUpper, quadrantOf, type ToothId, teethOf } from "./teeth";

export interface Boxes {
  appointments: boolean;
  commlog: boolean;
  family: boolean;
  superFamily: boolean;
  tasks: boolean;
  email: boolean;
  labCases: boolean;
  rx: boolean;
  sheets: boolean;
  planned: boolean;
  completed: boolean;
  existing: boolean;
  referred: boolean;
  conditions: boolean;
  notes: boolean;
  audit: boolean;
  selectedTeeth: boolean;
}
export type Box = keyof Boxes;

/** With their names, in the order of the tab Show. */
export const objectBoxes: readonly (readonly [Box, string])[] = [
  ["appointments", "Appointments"],
  ["commlog", "Commlog"],
  ["family", "Family"],
  ["superFamily", "Super Family"],
  ["tasks", "Tasks"],
  ["email", "Email"],
  ["labCases", "Lab Cases"],
  ["rx", "Rx"],
  ["sheets", "Sheets"],
];
export const procedureBoxes: readonly (readonly [Box, string])[] = [
  ["planned", "Treat Plan"],
  ["completed", "Completed"],
  ["existing", "Existing"],
  ["referred", "Referred"],
  ["conditions", "Conditions"],
];

const setAll = (boxes: Boxes, names: readonly (readonly [Box, string])[], is: boolean): Boxes => ({
  ...boxes,
  ...Object.fromEntries(names.map(([name]) => [name, is])),
});

/** The button All, and what stands there when the practice has no chart views. */
export const everything = (audit = false): Boxes => ({
  appointments: true,
  commlog: true,
  family: true,
  superFamily: true,
  tasks: true,
  email: true,
  labCases: true,
  rx: true,
  sheets: true,
  planned: true,
  completed: true,
  existing: true,
  referred: true,
  conditions: true,
  notes: true,
  audit,
  selectedTeeth: false,
});

/** The button None. Audit stays as it is. */
export function none(boxes: Boxes): Boxes {
  const empty = setAll(setAll(boxes, objectBoxes, false), procedureBoxes, false);
  return { ...empty, notes: false, selectedTeeth: false };
}

/** One box is clicked, and with it those that depend on it. */
export function ticked(boxes: Boxes, box: Box, is: boolean): Boxes {
  const next = { ...boxes, [box]: is };
  if (box === "commlog" && !is) return { ...next, family: false, superFamily: false };
  if (box === "family") return is ? { ...next, commlog: true } : { ...next, superFamily: false };
  if (box === "superFamily" && is) return { ...next, family: true, commlog: true };
  if (box === "selectedTeeth") return { ...setAll(setAll(next, procedureBoxes, true), objectBoxes, !is), notes: true };
  return next;
}

export function boxesOf(view: ChartView | undefined): Boxes {
  if (!view) return everything();
  const shows = (object: ChartView["ObjectTypes"][number]) =>
    view.ObjectTypes.includes(object) || view.ObjectTypes.includes("All");
  const has = (status: ChartView["ProcStatuses"][number]) =>
    view.ProcStatuses.includes(status) || view.ProcStatuses.includes("All");
  return {
    appointments: shows("Appointments"),
    commlog: shows("CommLog"),
    family: shows("CommLogFamily"),
    superFamily: shows("CommLogSuperFamily"),
    tasks: shows("Tasks"),
    email: shows("Email"),
    labCases: shows("LabCases"),
    rx: shows("Rx"),
    sheets: shows("Sheets"),
    planned: has("TP"),
    completed: has("C"),
    existing: has("EC"),
    referred: has("R"),
    conditions: has("Cn"),
    notes: view.ShowProcNotes,
    audit: view.IsAudit,
    selectedTeeth: view.SelectedTeethOnly,
  };
}

// ---- Dates -----------------------------------------------------------------------------------------------------------------------------

/** First and last day, both with what is on them. Null: no limit at this end. */
export interface Dates {
  from: Day | null;
  to: Day | null;
}

export const dateChoices = [
  ["All", "All dates"],
  ["Today", "Today"],
  ["Yesterday", "Yesterday"],
  ["ThisYear", "This year"],
  ["LastYear", "Last year"],
] as const;

export function datesOf(showing: ChartView["DatesShowing"], today: Day): Dates {
  const { year } = parts(today);
  const whole = (one: number): Dates => ({ from: `${one}-01-01`, to: `${one}-12-31` });
  switch (showing) {
    case "Today":
      return { from: today, to: today };
    case "Yesterday":
      return { from: addDays(today, -1), to: addDays(today, -1) };
    case "ThisYear":
      return whole(year);
    case "LastYear":
      return whole(year - 1);
    default:
      return { from: null, to: null };
  }
}

/** A row without a day stands before all others. */
export const isWithin = (day: Day | null, { from, to }: Dates): boolean =>
  !(from && (day ?? "") < from) && !(to && (day ?? "") > to);

// ---- Rows ------------------------------------------------------------------------------------------------------------------------------

export interface Filter {
  boxes: Boxes;
  dates: Dates;
  teeth: readonly ToothId[];
  /** The treatment plans stand in place of the list: then inactive plans count for the tooth chart. */
  showsPlans?: boolean;
  showsAutomatic?: boolean;
}

function hasStatus({ ProcStatus, IsLocked }: Procedure, { boxes, showsPlans }: Filter): boolean {
  switch (ProcStatus) {
    case "TP":
      return boxes.planned;
    case "C":
      return boxes.completed;
    case "EC":
    case "EO":
      return boxes.existing;
    case "R":
      return boxes.referred;
    case "Cn":
      return boxes.conditions;
    case "D":
      return boxes.audit || (boxes.completed && Boolean(IsLocked));
    case "TPi":
      return Boolean(showsPlans);
    default:
      return false;
  }
}

/** Whether a procedure is on one of these teeth. For the whole mouth and for a sextant it never is. */
export function isOnTeeth(
  { ToothNum, ToothRange = "", Surf }: Procedure,
  code: Code | undefined,
  teeth: readonly ToothId[],
) {
  switch (code?.TreatArea) {
    case "Surf":
    case "Tooth":
      return teeth.some((tooth) => tooth === ToothNum);
    case "ToothRange":
      return teethOf(ToothRange).some((tooth) => isToothId(tooth) && teeth.includes(tooth));
    case "Quad":
      return teeth.some((tooth) => quadrantOf(tooth) === Surf);
    case "Arch":
      return teeth.some((tooth) => (isUpper(tooth) ? "U" : "L") === Surf);
    default:
      return false;
  }
}

/** Whether the boxes let a procedure through, whatever its date: the tooth chart shows these. */
export const showsProcedure = (procedure: Procedure, filter: Filter, lists: Lists): boolean =>
  hasStatus(procedure, filter) &&
  (!filter.boxes.selectedTeeth || isOnTeeth(procedure, lists.code(procedure.CodeNum), filter.teeth));

function showsOther(row: Row, { boxes, showsAutomatic = true }: Filter, chart: Chart, lists: Lists): boolean {
  const isOthers = row.PatNum !== undefined && row.PatNum !== chart.PatNum;
  switch (row.ObjectType) {
    case "Appointment":
      return boxes.appointments;
    case "Commlog":
      if (!boxes.commlog || (!showsAutomatic && isAutomatic(row, lists))) return false;
      if (!isOthers) return true;
      if (!boxes.family) return false;
      return (
        boxes.superFamily ||
        !lists.isOn("ShowFeatureSuperfamilies") ||
        chart.Family.Members.some((one) => one.PatNum === row.PatNum)
      );
    case "Task":
      return boxes.tasks && (!isOthers || boxes.family);
    case "Email":
      return boxes.email && !row.Email?.HideIn?.includes("ChartProgNotes");
    case "LabCase":
      return boxes.labCases;
    case "Rx":
      return boxes.rx;
    default:
      return boxes.sheets;
  }
}

/** The rows that show, in their order. */
export function linesShown(lines: readonly Line[], filter: Filter, chart: Chart, lists: Lists): readonly Line[] {
  const byTeeth = filter.boxes.selectedTeeth;
  const shown = new Set<number>();
  if (byTeeth)
    for (const { row, isGroupNote } of lines)
      if (row.Procedure && !isGroupNote && showsProcedure(row.Procedure, filter, lists)) shown.add(row.ObjectNum);
  return lines.filter(({ row, day, isGroupNote }) => {
    if (!isWithin(day, filter.dates)) return false;
    if (!row.Procedure) return showsOther(row, filter, chart, lists);
    if (!isGroupNote || !byTeeth) return showsProcedure(row.Procedure, filter, lists);
    const { GroupProcNums = [] } = row.Procedure;
    return GroupProcNums.length === 0 || GroupProcNums.some((one) => shown.has(one));
  });
}

/** Every word must be somewhere in the row: in what its columns show or, if the notes show, in its note. */
export function search(
  lines: readonly Line[],
  words: string,
  textsOf: (line: Line) => readonly string[],
  showsNotes: boolean,
): readonly Line[] {
  const wanted = words.toLowerCase().split(/\s+/).filter(Boolean);
  if (wanted.length === 0) return lines;
  return lines.filter((line) => {
    const text = [...textsOf(line), showsNotes ? line.note : ""].join("\n").toLowerCase();
    return wanted.every((word) => text.includes(word));
  });
}

// ---- Order -----------------------------------------------------------------------------------------------------------------------------

/** Each group note with its procedures right above it. One that is in several stands with the newest (ProgNotesGroupOrder). */
export function inGroups(lines: readonly Line[]): readonly Line[] {
  const groupOf = new Map<number, number>();
  for (const { row, isGroupNote } of lines)
    if (isGroupNote)
      for (const one of row.Procedure?.GroupProcNums ?? [])
        groupOf.set(one, Math.max(groupOf.get(one) ?? 0, row.ObjectNum));
  if (groupOf.size === 0) return lines;
  const group = ({ row, isGroupNote }: Line) =>
    row.Procedure && !isGroupNote ? groupOf.get(row.ObjectNum) : undefined;
  const members = new Map<number, Line[]>();
  for (const line of lines) {
    const number = group(line);
    if (number !== undefined) members.set(number, [...(members.get(number) ?? []), line]);
  }
  return lines.flatMap((line) => {
    if (line.isGroupNote) return [...(members.get(line.row.ObjectNum) ?? []), line];
    return group(line) === undefined ? [line] : [];
  });
}

/**
 * The newest rows, which came first, and the older ones behind them as one list: the older ones before the newer ones of the same kind of
 * place, each at its day. Where a row came twice the first answer is right. Notes that were left out at first are put in.
 */
export function merged(first: Chart, older: readonly Chart[]): readonly Row[] {
  const rows = first.ProgressNotes ?? [];
  if (older.length === 0) return rows;
  const known = new Set(rows.map(keyOf));
  const late: Row[] = [];
  const notes = new Map<number, Procedure["Notes"]>();
  for (const part of older) {
    for (const row of part.ProgressNotes ?? [])
      if (!known.has(keyOf(row))) {
        known.add(keyOf(row));
        late.push(row);
      }
    for (const { ProcNum, Notes } of part.ProcNotes ?? []) notes.set(ProcNum, Notes);
  }
  const filled = rows.map((row) => {
    const found = row.Procedure?.IsNoteLeftOut ? notes.get(row.ObjectNum) : undefined;
    return found && row.Procedure
      ? { ...row, Procedure: { ...row.Procedure, Notes: found, IsNoteLeftOut: false } }
      : row;
  });
  return inTurn(filled, late);
}

/** Within a day: appointments, procedures, commlogs and tasks, e-mails, the rest. */
const rank = ({ ObjectType }: Row): number =>
  ({ Appointment: 0, Procedure: 1, Commlog: 2, Task: 2, Email: 3 })[ObjectType as string] ?? 4;

const isBefore = (one: Row, other: Row): boolean => {
  const days = (one.Date ?? "").localeCompare(other.Date ?? "");
  if (days !== 0) return days < 0;
  if (rank(one) !== rank(other)) return rank(one) < rank(other);
  return (one.Time ?? "") < (other.Time ?? "");
};

/**
 * Puts the older rows into the list without a change in the order of what is there. A group note stands behind its procedures, whatever its
 * own day, so the list isn't simply sorted by day.
 */
function inTurn(rows: readonly Row[], late: readonly Row[]): readonly Row[] {
  const waiting = late.toSorted((one, other) => (isBefore(one, other) ? -1 : isBefore(other, one) ? 1 : 0));
  const result: Row[] = [];
  let next = 0;
  for (const row of rows) {
    for (let one = waiting[next]; one && isBefore(one, row); one = waiting[next]) {
      result.push(one);
      next += 1;
    }
    result.push(row);
  }
  return [...result, ...waiting.slice(next)];
}
