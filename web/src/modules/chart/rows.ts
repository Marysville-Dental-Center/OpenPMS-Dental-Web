// SPDX-License-Identifier: AGPL-3.0-or-later
// How a row of the progress notes is worded and colored (ChartModules.MakeProgNotes and GridProgRowConstruction in the Windows app).
import type { Schemas } from "../../api/types";
import { groupCode } from "../../app/picking/names";
import { fromArgb } from "../../ui/colors";
import { type Day, shortDate } from "../../ui/dates";
import { showMoney, toCents } from "../../ui/money";
import type { Lists } from "./lists";
import {
  type Numbering,
  numberingOf,
  quadrantOf,
  showRange,
  showSextant,
  showSurfaces,
  showTooth,
  teethOf,
} from "./teeth";

export type Chart = Schemas["ChartModule"];
export type Row = Schemas["ChartModuleRow"];
export type Procedure = Schemas["ChartModuleProcedure"];
export type ProcNote = Schemas["ChartModuleProcNote"];

export { groupCode };

export interface Words {
  time: string;
  timeEnd: string;
  length: string;
  tooth: string;
  surfaces: string;
  quadrant: string;
  diagnosis: string;
  description: string;
  status: string;
  provider: string;
  amount: string;
  code: string;
  user: string;
  signed: string;
  priority: string;
  prognosis: string;
  dateTP: string;
  dateEntry: string;
  abbreviation: string;
  locked: string;
  sentByHL7: string;
  clinic: string;
  clinicName: string;
  attachment: string;
}

/** A row with all that is shown of it. */
export interface Line extends Words {
  /** "Procedure 4471": numbers are counted for each kind apart. */
  key: string;
  row: Row;
  day: Day | null;
  note: string;
  /** #rrggbb */
  ink: string | undefined;
  ground: string | undefined;
  isGroupNote: boolean;
}

const nothing: Words = {
  time: "",
  timeEnd: "",
  length: "",
  tooth: "",
  surfaces: "",
  quadrant: "",
  diagnosis: "",
  description: "",
  status: "",
  provider: "",
  amount: "",
  code: "",
  user: "",
  signed: "",
  priority: "",
  prognosis: "",
  dateTP: "",
  dateEntry: "",
  abbreviation: "",
  locked: "",
  sentByHL7: "",
  clinic: "",
  clinicName: "",
  attachment: "",
};

const white = "#ffffff";
export const black = "#000000";

export const keyOf = (row: Row): string => `${row.ObjectType} ${row.ObjectNum}`;

// ---- Times, as the API writes them: the practice's clock, without a zone ---------------------------------------------------------------

/** "2026-01-12" of "2026-01-12T14:30:00". */
export const dayOf = (time: string | null | undefined): Day | null =>
  time && time >= "1880" ? time.slice(0, 10) : null;

/** "2:30 PM" of "2026-01-12T14:30:00" or "14:30:00". */
export function clock(time: string | null | undefined): string {
  const [, hour, minute] = /(?:^|T)(\d\d):(\d\d)/.exec(time ?? "") ?? [];
  if (hour === undefined) return "";
  return `${Number(hour) % 12 || 12}:${minute} ${Number(hour) < 12 ? "AM" : "PM"}`;
}

/** "2:30p", for a narrow column. Midnight is no time. */
export function shortClock(time: string | null | undefined): string {
  const words = clock(time);
  return !words || /(?:^|T)00:00(:00)?/.test(time ?? "")
    ? ""
    : words.replace(/ (.).$/, (_, half) => half.toLowerCase());
}

export const dateAndTime = (time: string | null | undefined): string =>
  [shortDate(dayOf(time)), clock(time)].filter(Boolean).join(" ");

/** "1:30" */
const hours = (minutes: number): string =>
  minutes <= 0 ? "" : `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, "0")}`;

const minutesBetween = (from: string, to: string): number =>
  Math.round((Date.parse(`${to.slice(0, 19)}Z`) - Date.parse(`${from.slice(0, 19)}Z`)) / 60_000);

const weekdays = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const weekday = (day: Day) => weekdays[new Date(`${day}T00:00:00Z`).getUTCDay()] ?? "";

// ---- Notes -----------------------------------------------------------------------------------------------------------------------------

/** What records by itself: a reminder that was sent, a form that came in. */
export function isAutomatic(row: Row, lists: Lists): boolean {
  if (row.ObjectType !== "Commlog") return false;
  const use = lists.def(row.Commlog?.CommType)?.ItemValue.toUpperCase() ?? "";
  if (!automaticTypes.has(use)) return false;
  return (row.Commlog?.CommSource ?? "User") !== "User" || use === "FHIR";
}
const automaticTypes: ReadonlySet<string> = new Set(["APPT", "FIN", "RECALL", "MISC", "TEXT", "ODHQ", "REACT", "FHIR"]);

/** Of an automatic commlog only the beginning is shown. */
export function firstLine(note: string): string {
  const end = note.search(/\r?\n/);
  if (end >= 0 && end <= 38) return `${note.slice(0, end)}(...)`;
  return note.length > 38 ? `${note.slice(0, 38)}(...)` : note;
}

/** The newest first, as the API gives them. */
const newestFirst = (notes: readonly ProcNote[]) =>
  notes.toSorted(
    (one, other) =>
      (other.EntryDateTime ?? "").localeCompare(one.EntryDateTime ?? "") || other.ProcNoteNum - one.ProcNoteNum,
  );

/** The names of those who have signed; "Signed" for one whose name is gone; nothing when nobody has. */
export function signers(note: ProcNote, lists: Lists): string {
  if (!note.IsSigned && !note.IsSigned2) return "";
  const names = [
    note.IsSigned && lists.user(note.UserNum)?.UserName,
    note.IsSigned2 && lists.user(note.UserNum2)?.UserName,
  ];
  return names.filter(Boolean).join(", ") || "Signed";
}

const ruler = "-".repeat(54);

/** Every version of a note, each with when, who and whether it was signed. */
function allNotes(notes: readonly ProcNote[], lists: Lists): string {
  return notes
    .map((note) => {
      const second = note.IsSigned2 ? `(signature 2: ${lists.user(note.UserNum2)?.UserName ?? ""})` : "";
      const head = [
        dateAndTime(note.EntryDateTime),
        lists.user(note.UserNum)?.UserName,
        note.IsSigned && "(signed)",
        second,
      ];
      return `${head.filter(Boolean).join("  ")}\n${note.Note ?? ""}`;
    })
    .join(`\n${ruler}\n`);
}

// ---- The kinds of rows -----------------------------------------------------------------------------------------------------------------

/** Places in the category ProgNoteColors: the color of the text, and for some kinds the next one is that of the ground. */
const inkOfStatus: Readonly<Record<string, number>> = { TP: 0, TPi: 0, C: 1, EC: 2, EO: 3, R: 4, Cn: 22 };

const withProvider: ReadonlySet<string> = new Set(["Procedure", "Rx", "ChartLetter"]);

export interface Context {
  lists: Lists;
  /** Whose chart it is. */
  PatNum: number;
  today: Day;
  isAudit: boolean;
  /** First names of those of the family, and of others whose rows are here. */
  nameOf: (PatNum: number) => string;
}

export function contextOf(chart: Chart, lists: Lists, today: Day, isAudit: boolean): Context {
  const names = new Map(
    [...chart.OtherPatients, ...chart.Family.Members].map((one) => [one.PatNum, one.FName || one.LName || ""]),
  );
  return { lists, PatNum: chart.PatNum, today, isAudit, nameOf: (PatNum) => names.get(PatNum) ?? "" };
}

export function lineOf(row: Row, context: Context): Line {
  const { lists } = context;
  const words = { ...nothing, time: shortClock(row.Time) };
  const line: Line = {
    ...words,
    key: keyOf(row),
    row,
    day: row.Date,
    note: row.Note ?? "",
    provider: withProvider.has(row.ObjectType) ? (lists.provider(row.ProvNum)?.Abbr ?? "") : "",
    user: lists.user(row.UserNum)?.UserName ?? "",
    signed: row.Signed === "Yes" ? "Signed" : row.Signed === "Partly" ? "Partial" : "",
    clinic: lists.clinic(row.ClinicNum)?.Abbr ?? "",
    clinicName: lists.clinic(row.ClinicNum)?.Description ?? "",
    ink: black,
    ground: undefined,
    isGroupNote: false,
  };
  const colors = lists.defsOf("ProgNoteColors");
  const color = (place: number) => fromArgb(colors[place]?.ItemColor ?? 0);
  const paint = (ink: number) => {
    line.ink = color(ink) ?? black;
    line.ground = color(ink + 1);
  };
  const whose = row.PatNum && row.PatNum !== context.PatNum ? `(${context.nameOf(row.PatNum)}) ` : "";

  if (row.Procedure) Object.assign(line, ofProcedure(row, row.Procedure, line, context));
  else if (row.ObjectType === "Appointment") {
    const { AptStatus = "None", ProcDescript = "", Pattern = "" } = row.Appointment ?? {};
    const at = clock(row.Time ?? "00:00");
    const day = row.Date ?? "";
    if (AptStatus === "Broken" || AptStatus === "UnschedList") paint(14);
    else if (AptStatus === "Planned") paint(16);
    else if (AptStatus === "PtNote") paint(18);
    else if (AptStatus === "PtNoteCompleted") paint(20);
    else paint(day === context.today ? 8 : day < context.today ? 10 : 12);
    const heads: Readonly<Record<string, string>> = {
      Broken: `BROKEN Appointment - ${at}\n${ProcDescript}`,
      UnschedList: `UNSCHEDULED Appointment - ${at}\n${ProcDescript}`,
      Planned: `PLANNED Appointment\n${ProcDescript}`,
      PtNote: `*** Patient NOTE  *** - ${at}`,
      PtNoteCompleted: `** Complete Patient NOTE ** - ${at}`,
    };
    line.description = (heads[AptStatus] ?? `Appointment - ${at}\n${ProcDescript}`).trimEnd();
    if (Pattern) line.length = hours(Pattern.length * 5);
  } else if (row.ObjectType === "Commlog") {
    const type = lists.def(row.Commlog?.CommType);
    line.ink = fromArgb(type?.ItemColor ?? 0) ?? color(6) ?? black;
    line.description = `${whose}Comm - ${type?.ItemName ?? ""}`;
    const end = row.Commlog?.DateTimeEnd;
    if (dayOf(end) && end) line.length = hours(minutesBetween(`${row.Date}T${row.Time ?? "00:00:00"}`, end));
    if (isAutomatic(row, lists)) line.note = firstLine(line.note);
  } else if (row.ObjectType === "Task") {
    const { TaskStatus, TaskListPath = "", AttachmentCount = 0, Notes = [] } = row.Task ?? {};
    paint(TaskStatus === "Done" ? 20 : 18);
    line.description = `${whose}${TaskStatus === "Done" ? "Completed " : ""}Task - In List: ${TaskListPath}`;
    line.attachment = AttachmentCount > 0 ? "X" : "";
    const first = line.note.startsWith("==") || !line.user ? line.note : `${line.user} - ${line.note}`;
    const answers = Notes.map(
      (note) => `==${lists.user(note.UserNum)?.UserName ?? ""} - ${dateAndTime(note.DateTimeNote)} - ${note.Note}`,
    );
    line.note = [first, ...answers].join("\n");
    line.user = "";
  } else if (row.ObjectType === "Email") {
    line.ink = color(6) ?? black;
    line.description = `Email - ${row.Email?.SentOrReceived === "Neither" ? "(unsent) " : ""}${row.Email?.Subject ?? ""}`;
    if (row.Email?.HtmlType === "RawHtml") line.note = "Raw HTML Email";
  } else if (row.ObjectType === "LabCase") {
    line.ink = color(7) ?? black;
    line.description = ofLabCase(row);
  } else if (row.ObjectType === "Rx") {
    const { RxType, Drug = "", Disp = "", PharmacyNum, DateTStamp } = row.Rx ?? {};
    if (RxType === "Rx" || RxType === undefined) {
      line.ink = color(5) ?? black;
      const pharmacy = PharmacyNum ? `\n${lists.pharmacy(PharmacyNum)?.StoreName ?? ""}` : "";
      line.description = `Rx - ${Drug} - #${Disp}${pharmacy}`.trimEnd();
      line.user = "";
    } else {
      line.description = `PDMP Access: ${RxType.replace("Access", "")}\nTime Accessed: ${clock(DateTStamp)}`;
    }
  } else if (row.ObjectType === "Questionnaire") {
    line.ink = color(6) ?? black;
    line.description = "Questionnaire";
  } else if (row.ObjectType === "ChartLetter") {
    const { ChartLetterStatus, Description } = row.ChartLetter ?? {};
    const state = { Current: "", Superseded: " (old version)", Deleted: " (deleted)" }[ChartLetterStatus ?? "Current"];
    line.description = `Chart Letter${Description?.trim() ? ` - ${Description}` : ""}${state}`;
  } else {
    const form = row.Sheet ?? row.EForm;
    // Of a consent the answer says by leaving the signature out that no box is signed, and not whose boxes are when it is some of them: the form itself
    // tells that. Other forms may have no place for a signature, which the answer doesn't tell.
    const signed = { Yes: "", Partly: " (partly signed)", None: " (not signed)" }[row.Signed ?? "None"];
    const state = row.Sheet?.IsDeleted ? " (deleted)" : row.Sheet?.SheetType === "Consent" ? signed : "";
    line.description = `${whose}${form?.Description ?? ""}${state}`;
  }
  if (row.ObjectType === "Sheet" || row.ObjectType === "EForm" || row.ObjectType === "ChartLetter") {
    line.dateTP = shortDate(row.Date);
    line.dateEntry = shortDate(row.Date);
  }
  // White is the ground of the list itself, where a selected row still looks selected.
  if (line.ground === white) line.ground = undefined;
  return line;
}

function ofLabCase({ LabCase }: Row): string {
  if (!LabCase) return "";
  const { IsLaboratoryGone, LaboratoryName, LaboratoryPhone = "", DateTimeDue } = LabCase;
  const due = dayOf(DateTimeDue);
  const state = dayOf(LabCase.DateTimeChecked)
    ? "Quality Checked"
    : dayOf(LabCase.DateTimeRecd)
      ? "Received"
      : dayOf(LabCase.DateTimeSent)
        ? "Sent"
        : "";
  return [
    `LabCase - ${IsLaboratoryGone ? "(laboratory not found)" : `${LaboratoryName} ${LaboratoryPhone}`}`.trimEnd(),
    due && `Due ${weekday(due)} ${dateAndTime(DateTimeDue)}`,
    state,
  ]
    .filter(Boolean)
    .join("\n");
}

function ofProcedure(row: Row, procedure: Procedure, line: Line, context: Context): Partial<Line> {
  const { lists, isAudit, today } = context;
  const code = lists.code(procedure.CodeNum);
  const numbering = numberingOf(lists.pref("UseInternationalToothNumbers"));
  const { ProcStatus, ToothNum = "", ToothRange = "", Surf = "" } = procedure;
  const isInvalid = ProcStatus === "D" && procedure.IsLocked;
  const notes = newestFirst(procedure.Notes ?? []);
  const newest = notes[0];
  const times = (procedure.UnitQty ?? 0) + (procedure.BaseUnits ?? 0);
  const fee = (procedure.ProcFee ?? 0) * (times > 0 ? times : 1);
  let description = code?.LaymanTerm || code?.Descript || "";
  if (ToothRange) description += ` #${showRange(ToothRange, numbering)}`;
  if (isInvalid) description = `-invalid- ${description}`;
  if (procedure.ProcNumLab) description = `^ ^ ${description}`;
  const isOwnColor = lists.isOn("UseProviderColorsInChart") && (ProcStatus === "C" || ProcStatus === "EC");
  const ofProvider = isOwnColor ? lists.provider(row.ProvNum) : undefined;
  const isToday = dayOf(procedure.AptDateTime) === today;
  const place = inkOfStatus[ProcStatus];
  return {
    timeEnd: shortClock(procedure.ProcTimeEnd),
    tooth: showTooth(ToothNum, numbering),
    surfaces: surfacesOf(code?.TreatArea, procedure, numbering),
    quadrant: quadrantOfProcedure(code?.TreatArea, ToothNum, ToothRange, Surf),
    diagnosis: lists.def(procedure.Dx)?.ItemValue ?? "",
    description,
    status: isInvalid ? "Invalid" : procedure.MultiVisit?.IsInProcess ? "In Process" : ProcStatus,
    amount: showMoney(toCents(fee)),
    code: code?.ProcCode ?? "",
    user: isAudit ? "" : (lists.user(newest?.UserNum)?.UserName ?? ""),
    signed: isAudit || !newest?.Note ? "" : signers(newest, lists) || "Unsigned",
    priority: lists.def(procedure.Priority)?.ItemName ?? "",
    prognosis: lists.def(procedure.Prognosis)?.ItemName ?? "",
    dateTP: shortDate(procedure.DateTP),
    dateEntry: shortDate(procedure.DateEntryC),
    abbreviation: code?.AbbrDesc ?? "",
    locked: procedure.IsLocked ? "X" : "",
    sentByHL7: procedure.IsHL7Sent ? "X" : "",
    note: isAudit ? allNotes(notes, lists) : (newest?.Note ?? ""),
    ink: (place !== undefined && fromArgb(lists.defsOf("ProgNoteColors")[place]?.ItemColor ?? 0)) || black,
    ground: ofProvider
      ? fromArgb(ofProvider.ProvColor)
      : isToday
        ? fromArgb(lists.defsOf("MiscColors")[6]?.ItemColor ?? 0)
        : line.ground,
    isGroupNote: code?.ProcCode === groupCode,
  };
}

/** What stands in the column Surf: surfaces, the sextant, or the quadrant or arch as it is. */
export function surfacesOf(
  area: string | undefined,
  { Surf = "", ToothNum = "", IsLingualClassV = false }: Pick<Procedure, "Surf" | "ToothNum" | "IsLingualClassV">,
  numbering: Numbering,
): string {
  if (area === "Surf") return showSurfaces(Surf, ToothNum, IsLingualClassV);
  return area === "Sextant" ? showSextant(Surf, numbering) : Surf;
}

function quadrantOfProcedure(area: string | undefined, tooth: string, range: string, surfaces: string): string {
  if (area === "Tooth" || area === "Surf") return quadrantOf(tooth);
  if (area === "Quad") return surfaces;
  if (area !== "ToothRange") return "";
  const all = new Set(teethOf(range).map(quadrantOf));
  return all.size === 1 ? ([...all][0] ?? "") : "";
}
