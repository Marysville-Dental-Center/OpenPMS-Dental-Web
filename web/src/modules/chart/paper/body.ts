// SPDX-License-Identifier: AGPL-3.0-or-later
// The progress notes and the day report for the hospital as the web server takes them (POST /app/papers/Chart, docs/web-server.md, "Papers"): the
// rows as they stand in the list, each with its record's kind and number and with the values that its words were made from. The server reads the
// chart once more and compares, so a row that is no longer so is never printed.
import type { Day } from "../../../ui/dates";
import { shortDate } from "../../../ui/dates";
import { onPaper } from "../columns";
import { type Boxes, dateChoices, datesOf, type Filter, objectBoxes, procedureBoxes } from "../filters";
import type { ChartView, Lists } from "../lists";
import { type Chart, contextOf, dayOf, type Line, lineOf, type Row } from "../rows";
import { numberingOf, showTooth } from "../teeth";

/** What the page has to print now. */
export interface Printable {
  chart: Chart;
  rows: readonly Row[];
  /** Those that the list shows, in their order. */
  shown: readonly Line[];
  lists: Lists;
  today: Day;
  view: ChartView | undefined;
  /** Somebody has changed a box or the dates since the view was taken. */
  isCustom: boolean;
  filter: Filter;
  words: string;
  /** The rows of other days than procedures before this one aren't loaded. Null: all are here. */
  olderFrom: string | null;
}

/** Which of the two papers. */
export type Wanted = { kind: "ProgressNotes" } | { kind: "HospitalDayReport"; day: Day; isWithoutPicture?: boolean };

type Seen = Readonly<Record<string, string | number | boolean>>;
export interface PaperRow {
  ObjectType: Row["ObjectType"];
  ObjectNum: number;
  Seen: Seen;
  Cells: readonly string[];
  Note: string;
  /** #rrggbb */
  Color: string;
  Ground?: string;
}
export interface PaperBody {
  PatNum: number;
  Kind: Wanted["kind"];
  Filter?: object;
  Day?: Day;
  WithoutPicture?: true;
  /** How many rows the page had in all. */
  Known: number;
  OlderFrom: string | null;
  Columns: readonly { Name: string; Heading: string; Width: number }[];
  Rows: readonly PaperRow[];
}

/** Word for word what the server looks for below an e-mail that came without its end. */
const goesOn = "This e-mail goes on. Only its beginning is here.";

/** What the server always compares, by the names of the API. What a record has nothing of is left out there, and here. */
function seenOf(row: Row): Seen {
  const { Procedure: procedure } = row;
  const newest = procedure?.Notes?.toSorted(
    (one, other) =>
      (other.EntryDateTime ?? "").localeCompare(one.EntryDateTime ?? "") || other.ProcNoteNum - one.ProcNoteNum,
  )[0];
  const own: Readonly<Record<string, unknown>> = procedure
    ? {
        CodeNum: procedure.CodeNum,
        ProcStatus: procedure.ProcStatus,
        ToothNum: procedure.ToothNum,
        Surf: procedure.Surf,
        ProcFee: procedure.ProcFee,
        ProcNoteNum: newest?.ProcNoteNum,
        Note: newest?.Note,
      }
    : {
        AptStatus: row.Appointment?.AptStatus,
        ProcDescript: row.Appointment?.ProcDescript,
        CommType: row.Commlog?.CommType,
        TaskStatus: row.Task?.TaskStatus,
        Subject: row.Email?.Subject,
        LaboratoryName: row.LabCase?.LaboratoryName,
        RxType: row.Rx?.RxType,
        Drug: row.Rx?.Drug,
        Disp: row.Rx?.Disp,
        Description: (row.Sheet ?? row.EForm ?? row.ChartLetter)?.Description,
        Note: row.Note,
      };
  const all: readonly (readonly [string, unknown])[] = Object.entries({ Date: row.Date, Time: row.Time, ...own });
  return Object.fromEntries(all.filter(([, value]) => Boolean(value))) as Seen;
}

function paperRow(line: Line, columns: ReturnType<typeof onPaper>, showsNotes: boolean): PaperRow {
  const { row, note, ink, ground } = line;
  const whole = row.IsNoteCut ? `${note}\n${goesOn}` : note;
  return {
    ObjectType: row.ObjectType,
    ObjectNum: row.ObjectNum,
    Seen: seenOf(row),
    Cells: columns.map(({ text }) => text(line)),
    Note: showsNotes ? whole : "",
    Color: ink ?? "#000000",
    ...(ground && { Ground: ground }),
  };
}

const namesOn = (boxes: Boxes): readonly string[] =>
  [...objectBoxes, ...procedureBoxes].filter(([box]) => boxes[box]).map(([, name]) => name);

function filterOf({ view, isCustom, filter, words, lists, today }: Printable): object {
  const { boxes, dates, teeth, showsAutomatic = true } = filter;
  const period = dateChoices.find(([choice]) => {
    const one = datesOf(choice, today);
    return choice !== "All" && one.from === dates.from && one.to === dates.to;
  });
  const numbering = numberingOf(lists.pref("UseInternationalToothNumbers"));
  return {
    View: view?.Description ?? "",
    IsChanged: isCustom,
    ...(period && { Period: period[1] }),
    From: dates.from,
    To: dates.to,
    Boxes: namesOn(boxes),
    ShowsNotes: boxes.notes,
    Audit: boxes.audit,
    SuperFamily: asksSuperFamily(boxes, lists),
    Automatic: showsAutomatic,
    Search: words.trim(),
    Teeth: boxes.selectedTeeth ? teeth.map((tooth) => showTooth(tooth, numbering)) : [],
  };
}

/** Whether the chart was read with the commlogs of the whole super family. */
export const asksSuperFamily = (boxes: Boxes, lists: Lists): boolean =>
  boxes.superFamily && lists.isOn("ShowFeatureSuperfamilies");

/** What was completed on a day, and what of it was made invalid later, whatever the boxes say and as it is outside of Audit. */
export function linesOfDay({ chart, rows, lists, today }: Printable, day: Day): readonly Line[] {
  const context = contextOf(chart, lists, today, false);
  return rows
    .filter(({ Procedure: one, Date: on }) => {
      const isDone = one?.ProcStatus === "C" || (one?.ProcStatus === "D" && one.IsLocked);
      return isDone && dayOf(on) === day;
    })
    .map((row) => lineOf(row, context))
    .filter(({ isGroupNote }) => !isGroupNote);
}

export const linesFor = (printable: Printable, wanted: Wanted): readonly Line[] =>
  wanted.kind === "ProgressNotes" ? printable.shown : linesOfDay(printable, wanted.day);

export function bodyOf(printable: Printable, wanted: Wanted): PaperBody {
  const { chart, rows, view, lists, filter, olderFrom } = printable;
  const columns = onPaper(view, lists);
  const isOfDay = wanted.kind === "HospitalDayReport";
  return {
    PatNum: chart.PatNum,
    Kind: wanted.kind,
    ...(isOfDay ? { Day: wanted.day } : { Filter: filterOf(printable) }),
    ...(isOfDay && wanted.isWithoutPicture && { WithoutPicture: true as const }),
    Known: rows.length,
    OlderFrom: olderFrom,
    Columns: columns.map(({ name, head, width }) => ({ Name: name, Heading: head, Width: width })),
    Rows: linesFor(printable, wanted).map((line) => paperRow(line, columns, isOfDay || filter.boxes.notes)),
  };
}

/** "12/11/2026 Sample crown": for the question when something has changed. The server's refusal has only numbers. */
export const nameOf = (line: Line): string =>
  [shortDate(line.day), line.description.split("\n")[0]].filter(Boolean).join(" ");
