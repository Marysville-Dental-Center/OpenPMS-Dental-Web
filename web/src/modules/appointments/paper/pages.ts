// SPDX-License-Identifier: AGPL-3.0-or-later
// How the book is divided among sheets of paper (ControlApptPanel.PrintPage, FormApptPrintSetup.cs): so many operatories beside each other, so
// many whole hours below each other as the size of the letters leaves room for. All lengths are hundredths of an inch.
import type { Lists } from "../../../app/lists";
import { prefOf } from "../../../app/lists";
import { type Day, timeText } from "../../../ui/dates";
import {
  type Appointment,
  type Block,
  type BookLists,
  colorOfProvider,
  isNote,
  isOfDay,
  lengthOf,
  minutesOf,
  type Operatory,
  type Patient,
} from "../book/answers";
import { coloredProcedures, nameIn, textOf } from "../book/facts";
import { asapSlotsIn, asapSlotText, blockoutsIn, hoursIn } from "../book/hours";
import { mirrorsOf } from "../book/mirrors";
import { place } from "../book/place";
import type { View } from "../book/view";

export type Colors = "full" | "less" | "gray";
export interface Setup {
  /** Full hours. `to` is 24 for midnight. */
  from: number;
  to: number;
  /** In points. */
  letters: number;
  /** Operatories on a page. */
  columns: number;
  isAcross: boolean;
  colors: Colors;
}

/** "8:00:00 AM" and "2001-01-01 08:00:00" */
function hourOf(stored: string): number | null {
  const [, hour = "", half = ""] = /(\d{1,2}):\d{2}(?::\d{2})?\s*([AP]M)?\s*$/i.exec(stored) ?? [];
  if (!hour) return null;
  const number = Number(hour) % (half ? 12 : 24);
  return /p/i.test(half) ? number + 12 : number;
}
const colorsOf: readonly Colors[] = ["full", "less", "gray"];

/** As the practice has set it up. */
export function setupOf({ Prefs }: Lists<"Prefs">): Setup {
  const number = (name: string, otherwise: number) => Number(prefOf(Prefs, name)) || otherwise;
  return {
    from: hourOf(prefOf(Prefs, "ApptPrintTimeStart")) ?? 8,
    to: hourOf(prefOf(Prefs, "ApptPrintTimeStop")) || 24,
    letters: number("ApptPrintFontSize", 8),
    columns: number("ApptPrintColumnsPerPage", 10),
    isAcross: /^(1|true)$/i.test(prefOf(Prefs, "ApptPrintIsLandscape")),
    colors: colorsOf[number("ApptPrintColorBehavior", 0)] ?? "full",
  };
}

/** What can't be printed so, in the words of the old window. */
export function faultOf({ from, to, letters, columns }: Setup): string | null {
  if (from === to) return "Start time must be different than stop time.";
  if (to < from) return "Start time cannot exceed stop time.";
  if (!(columns >= 1)) return "Columns per page cannot be 0 or less.";
  if (columns > 255) return "There can be at most 255 operatories on a page.";
  return letters >= 4 && letters <= 20 ? null : "Letters have 4 to 20 points.";
}

export const head = { top: 65, side: 30, bottom: 40, room: 34, times: 38 };
export const lineOf = ({ letters }: Setup): number => (letters * 1.2 * 100) / 72;
export const sizeOf = ({ isAcross }: Setup) => (isAcross ? { width: 1100, height: 850 } : { width: 850, height: 1100 });

export interface PagePart {
  /** Columns from, and up to without it. */
  columns: readonly [number, number];
  /** Minutes of the day. */
  from: number;
  to: number;
}

/** `rows`: lines in an hour. A week stands beside each other on one sheet, however narrow that is. */
export function pagesOf(setup: Setup, count: number, rows: number, isWeek: boolean): readonly PagePart[] {
  const room = sizeOf(setup).height - head.top - head.bottom - head.room;
  const fits = room / (lineOf(setup) * rows);
  // An hour that is taller than the sheet is divided.
  const step = fits >= 1 ? Math.floor(fits) * 60 : ([30, 15, 12].find((minutes) => fits * 60 >= minutes) ?? 6);
  const wide = isWeek ? Math.max(count, 1) : setup.columns;
  const pages: PagePart[] = [];
  for (let from = setup.from * 60; from < setup.to * 60; from += step)
    for (let at = 0; at < count; at += wide)
      pages.push({ columns: [at, Math.min(at + wide, count)], from, to: Math.min(from + step, setup.to * 60) });
  return pages;
}

export interface Visit {
  key: number;
  start: number;
  stop: number;
  /** The share of the column. */
  at: number;
  of: number;
  name: string;
  /** What else the practice's view says of it, in its order. */
  lines: readonly string[];
  /** Medical: it stands there whole, or a mark says that there is something. */
  alerts: readonly string[];
  appointment: Appointment;
}
export interface Column {
  key: string;
  title: string;
  /** Whose operatory it is, or the day. */
  about: string;
  visits: readonly Visit[];
  /** When somebody works there. */
  hours: readonly { start: number; stop: number }[];
  blockouts: readonly { key: number; start: number; stop: number; text: string; color: number }[];
  /** Second copies of appointments that stand in another operatory. `isOver`: one of this operatory is there too, and stays readable. */
  mirrors: readonly { key: string; start: number; stop: number; text: string; color: number; isOver: boolean }[];
}

const medical = new Set(["MedUrgNote", "PremedFlag"]);
const names = new Set(["PatientName", "PatientNameF", "PatientNamePref", "ChartNumAndName", "PatNumAndName"]);

interface Book {
  view: View;
  lists: BookLists;
  blocks: readonly Block[];
  appointments: readonly Appointment[];
  patients: ReadonlyMap<number, Patient>;
}

function columnOf(
  operatory: Operatory,
  day: Day,
  isWeek: boolean,
  { view, lists, blocks, appointments, patients }: Book,
): Column {
  const here = blocks.filter((one) => one.SchedDate === day);
  const unassigned = Number(prefOf(lists.Prefs, "ScheduleProvUnassigned"));
  const own = appointments.filter((one) => one.Op === operatory.OperatoryNum && one.AptDateTime?.slice(0, 10) === day);
  const times = (one: Appointment) => {
    const start = minutesOf(one.AptDateTime);
    return { key: one.AptNum, start, stop: start + lengthOf(one) };
  };
  const places = place(own.map(times));
  const mirrors = view.hasMirrors
    ? appointments
        .filter((one) => one.AptDateTime?.slice(0, 10) === day)
        .flatMap((one) => mirrorsOf(one, view.operatories, here))
        .filter((one) => one.operatory === operatory.OperatoryNum)
    : [];
  const main = view.facts.filter((one) => one.at === "Main" && one.name !== "ConfirmedColor");
  const provider = lists.Providers.find(
    (one) => one.ProvNum === (operatory.IsHygiene ? operatory.ProvHygienist : operatory.ProvDentist),
  );
  return {
    key: `${day} ${operatory.OperatoryNum}`,
    title: operatory.Abbrev || operatory.OpName,
    about: isWeek ? day : (provider?.Abbr ?? ""),
    visits: own.map((appointment) => {
      const patient = patients.get(appointment.PatNum ?? 0);
      const about = { appointment, patient, lists, isLate: false };
      const does = coloredProcedures(appointment)
        .map(({ text }) => text.replace(/,\s*$/, ""))
        .join(", ");
      const say = (isWanted: (name: string) => boolean) =>
        main
          .filter((one) => isWanted(one.name))
          .flatMap((one) => (one.name === "ProcsColored" ? does : textOf(one, about)) || []);
      return {
        ...times(appointment),
        ...(places.get(appointment.AptNum) ?? { at: 0, of: 1 }),
        name: nameIn(patient) || "Patient is gone",
        lines: isNote(appointment) ? [appointment.Note] : say((name) => !medical.has(name) && !names.has(name)),
        alerts: say((name) => medical.has(name)),
        appointment,
      };
    }),
    mirrors: mirrors.map(({ appointment, start, stop, provider: number }) => ({
      key: `${appointment.AptNum} ${start}`,
      start,
      stop,
      text: `Mirror: ${nameIn(patients.get(appointment.PatNum ?? 0))}\n${appointment.ProcDescript}`,
      color: colorOfProvider(lists.Providers, number),
      isOver: own.map(times).some((one) => one.start < stop && one.stop > start),
    })),
    hours: hoursIn(operatory, here, unassigned).map((one) => ({
      start: minutesOf(one.StartTime),
      stop: minutesOf(one.StopTime),
    })),
    blockouts: [
      ...blockoutsIn(operatory, here).map((one) => {
        const type = lists.Defs.find(({ DefNum }) => DefNum === one.BlockoutType);
        return { one, text: [type?.ItemName, one.Note].filter(Boolean).join(": "), color: type?.ItemColor ?? 0 };
      }),
      ...asapSlotsIn(operatory, here).map((one) => ({ one, text: asapSlotText(one).replace("\n", ": "), color: 0 })),
    ]
      .filter(({ one }) => isOfDay(one))
      .map(({ one, text, color }) => ({
        key: one.ScheduleNum,
        start: minutesOf(one.StartTime),
        stop: minutesOf(one.StopTime),
        text,
        color,
      })),
  };
}

export const columnsOf = (days: readonly Day[], book: Book): readonly Column[] =>
  days.flatMap((day) => book.view.operatories.map((one) => columnOf(one, day, days.length > 1, book)));

/** So many letters go into a line of this width: of bold ones, and rather too few than too many. */
const lettersIn = (width: number, points: number): number =>
  Math.max(1, Math.floor((width * 72) / 100 / (points * 0.62)));
/** Lines that a text needs, word by word as the browser breaks them. */
function needs(text: string, letters: number): number {
  let lines = 0;
  for (const part of text.split("\n")) {
    let left = 0;
    lines += 1;
    for (const word of part.split(/\s+/)) {
      if (left > 0 && word.length + 1 <= left) left -= word.length + 1;
      else {
        if (left > 0 || word.length > letters) lines += Math.ceil(word.length / letters) - (left > 0 ? 0 : 1);
        left = letters - (word.length % letters || letters);
      }
    }
  }
  return lines;
}
/** The frame of a box takes some of its height. */
const frame = 3;

/**
 * What stands in the box of a visit that has `height` by `width`. A medical alert that doesn't fit as a whole isn't there, and the mark before
 * the name says so; it is never cut off.
 */
export function wordsIn(
  { name, lines, alerts, start }: Visit,
  height: number,
  width: number,
  setup: Setup,
): { title: string; isMarked: boolean; alerts: readonly string[]; lines: readonly string[] } {
  const letters = lettersIn(width, setup.letters);
  const room = Math.max(1, Math.floor((height - frame) / lineOf(setup)));
  // The name has one line, and the alerts come next.
  const needed = alerts.reduce((sum, text) => sum + needs(text, letters), 0);
  const isWhole = 1 + needed <= room;
  return {
    title: `${timeText(start).replace(/ [AP]M$/, "")} ${name}`,
    isMarked: alerts.length > 0 && !isWhole,
    alerts: isWhole ? alerts : [],
    lines,
  };
}
