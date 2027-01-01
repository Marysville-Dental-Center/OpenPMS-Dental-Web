// SPDX-License-Identifier: AGPL-3.0-or-later
// D Codes of Procedure Code Tools (FormProcTools.cs, ProcCodeImports.cs): a licensed code file that the practice has, read as the Windows app
// reads it, and what it changes here. Nothing of the codes' words comes with the program.
import type { Operations, Schemas } from "../../../api/types";
import { rootOf } from "../../../app/xml";
import { codeTextFault } from "./code";
import type { Code, Def } from "./list";
import { nCodes } from "./nCodes.data";

type Import = Operations["applyProcedureCodeImport"]["Body"];
type Add = NonNullable<Import["Adds"]>[number];
type Change = NonNullable<Import["Changes"]>[number];

const areas = ["None", "Surf", "Tooth", "Mouth", "Quad", "Sextant", "Arch", "ToothRange"] as const;
const paints = [
  "None",
  "Extraction",
  "Implant",
  "RCT",
  "PostBU",
  "FillingDark",
  "FillingLight",
  "CrownDark",
  "CrownLight",
  "BridgeDark",
  "BridgeLight",
  "DentureDark",
  "DentureLight",
  "Sealant",
  "Veneer",
  "Text",
  "RetainedRoot",
  "SpaceMaintainer",
  "TextBelow",
] as const;

export interface CodeRow {
  code: string;
  descript: string;
  abbr: string;
  category: string;
  time: string;
  area: Schemas["TreatmentArea"];
  paint: Schemas["ToothPaintingType"];
  noBillIns: boolean;
  isProsth: boolean;
  isHygiene: boolean;
  timeUnits: number;
  /** The code set has removed it. */
  isDeleted: boolean;
}
type Column = keyof CodeRow | null;

/** The file of another program may be in the old letters of Windows. */
export function textOf(bytes: Uint8Array): string {
  const begins = (...marks: readonly number[]) => marks.every((mark, at) => bytes[at] === mark);
  const as = (name: string, fatal = false) => new TextDecoder(name, { fatal }).decode(bytes);
  if (begins(0xff, 0xfe)) return as("utf-16le");
  if (begins(0xfe, 0xff)) return as("utf-16be");
  try {
    return as("utf-8", true);
  } catch {
    return as("windows-1252");
  }
}

const columns: readonly Column[] = [
  "code",
  "descript",
  "area",
  "noBillIns",
  "isProsth",
  "isHygiene",
  "paint",
  "category",
  "time",
  "abbr",
  "timeUnits",
  "isDeleted",
];
const heads: Readonly<Record<string, Column>> = {
  proccode: "code",
  code: "code",
  procedurecode: "code",
  cdtcode: "code",
  cdacode: "code",
  descript: "descript",
  description: "descript",
  nomenclature: "descript",
  abbrdesc: "abbr",
  abbreviation: "abbr",
  abbr: "abbr",
  proccatdescript: "category",
  category: "category",
  proccat: "category",
  treatarea: "area",
  treatmentarea: "area",
  painttype: "paint",
  proctime: "time",
  time: "time",
  nobillins: "noBillIns",
  isprosth: "isProsth",
  ishygiene: "isHygiene",
  canadatimeunits: "timeUnits",
  timeunits: "timeUnits",
  deleted: "isDeleted",
  isdeleted: "isDeleted",
  status: "isDeleted",
};
const headOf = (text: string): Column => heads[text.toLowerCase().replace(/[\s_-]/g, "")] ?? null;

/** With tabs where the line has one, else with commas; quotes as in a table. */
export function fieldsOf(line: string): readonly string[] {
  const between = line.includes("\t") ? "\t" : ",";
  const fields: string[] = [];
  let text = "";
  let isInside = false;
  let wasQuoted = false;
  for (let at = 0; at < line.length; at++) {
    const sign = line[at] ?? "";
    if (isInside) {
      if (sign !== '"') text += sign;
      else if (line[at + 1] === '"') {
        text += '"';
        at++;
      } else isInside = false;
    } else if (sign === between) {
      fields.push(text);
      text = "";
      wasQuoted = false;
    } else if (sign === '"' && !wasQuoted && !text.trim()) {
      text = "";
      isInside = true;
      wasQuoted = true;
    } else text += sign;
  }
  return [...fields, text];
}

const isYes = (text: string) => ["1", "true", "yes", "y", "x"].includes(text.trim().toLowerCase());
/** By its name or its number; blank is the first. */
function oneOf<One extends string>(text: string, all: readonly One[]): One | undefined {
  if (!text) return all[0];
  return /^\d+$/.test(text) ? all[Number(text)] : all.find((one) => one.toLowerCase() === text.toLowerCase());
}

const empty: CodeRow = {
  code: "",
  descript: "",
  abbr: "",
  category: "",
  time: "",
  area: "None",
  paint: "None",
  noBillIns: false,
  isProsth: false,
  isHygiene: false,
  timeUnits: 0,
  isDeleted: false,
};
const unitsOf = (text: string): number | null => {
  const units = Number(text);
  return Number.isFinite(units) && units >= 0 ? units : null;
};
type Fields = readonly (readonly [Column, string])[];
/** What is left as it is, where the rest of the row is taken. */
function noteOf(fields: Fields): string | null {
  const wrong = fields.find(([column, text]) => column === "timeUnits" && unitsOf(text) === null);
  return wrong ? `the time units of this row were left as they are: ${wrong[1].trim()}` : null;
}
/** One code, or why it can't be read. */
function rowOf(fields: Fields): CodeRow | string {
  const row = { ...empty };
  for (const [column, given] of fields) {
    const text = given.trim();
    if (column === "area") {
      const area = oneOf(text, areas);
      if (!area) return `invalid treatment area: ${text}`;
      row.area = area;
    } else if (column === "paint") {
      const paint = oneOf(text, paints);
      if (!paint) return `invalid paint type: ${text}`;
      row.paint = paint;
    } else if (column === "isDeleted")
      row.isDeleted = isYes(text) || ["deleted", "delete", "removed", "d"].includes(text.toLowerCase());
    else if (column === "noBillIns" || column === "isProsth" || column === "isHygiene") row[column] = isYes(text);
    else if (column === "timeUnits") row.timeUnits = unitsOf(text) ?? 0;
    else if (column) row[column] = text;
  }
  if (row.category.toLowerCase() === "obsolete") row.isDeleted = true;
  if (!row.code) return "no procedure code";
  const fault = codeTextFault(row.code);
  if (fault) return fault;
  if (row.descript.length > 255) return `description longer than 255 characters for ${row.code}`;
  if (row.abbr.length > 50) return `abbreviation longer than 50 characters for ${row.code}`;
  if (row.time && !/^[/Xx]{1,24}$/.test(row.time)) return `invalid time pattern for ${row.code}: ${row.time}`;
  return row;
}

export interface ReadCodes {
  rows: readonly CodeRow[];
  /** What was left out, with its line. */
  faults: readonly string[];
  /** What was left as it is in rows that are taken. */
  notes: readonly string[];
}
export function readCodes(text: string): ReadCodes {
  const found: { at: string; row: CodeRow | string; note: string | null }[] = [];
  if (text.trimStart().startsWith("<")) {
    const root = rootOf(text.trimStart());
    if (root?.nodeName !== "ArrayOfProcedureCode")
      return { rows: [], faults: ["The XML file could not be read."], notes: [] };
    for (const [at, element] of [...root.children].entries()) {
      // There a category stands by its name only in ProcCatDescript; ProcCat is a number of another practice.
      const fields = [...element.children]
        .filter(({ nodeName }) => nodeName !== "ProcCat")
        .map((one) => [headOf(one.nodeName), one.textContent ?? ""] as const);
      found.push({ at: `Code ${at + 1}`, row: rowOf(fields), note: noteOf(fields) });
    }
  } else {
    let named: readonly Column[] | null = null;
    for (const [at, line] of text.split(/\r\n|\r|\n/).entries()) {
      if (!line.trim() || line.trimStart().startsWith("#")) continue;
      const fields = fieldsOf(line);
      if (!named) {
        // The first line names the columns, or they come in the usual order.
        const first = fields.map(headOf);
        named = first.includes("code") ? first : columns;
        if (named === first) continue;
      }
      const order = named;
      const own = fields.map((one, place) => [order[place] ?? null, one] as const);
      found.push({ at: `Line ${at + 1}`, row: rowOf(own), note: noteOf(own) });
    }
  }
  const rows = new Map<string, CodeRow>();
  const faults: string[] = [];
  const notes: string[] = [];
  for (const { at, row, note } of found)
    if (typeof row === "string") faults.push(`${at}: ${row}`);
    else if (rows.has(row.code)) faults.push(`${at}: code listed twice, skipped: ${row.code}`);
    else {
      rows.set(row.code, row);
      if (note) notes.push(`${at}: ${note}`);
    }
  return { rows: [...rows.values()], faults, notes };
}

/** Where most codes of the same block are, D27.. with D2741. */
function categoryFor(code: string, codes: readonly Code[], defs: readonly Def[]): string {
  const block = code.slice(0, -2);
  const visible = new Map(defs.filter(({ IsHidden }) => !IsHidden).map((one) => [one.DefNum, one]));
  const counts = new Map<number, number>();
  for (const { ProcCode, ProcCat } of codes)
    if (ProcCode.length === code.length && ProcCode.startsWith(block) && ProcCat && visible.has(ProcCat))
      counts.set(ProcCat, (counts.get(ProcCat) ?? 0) + 1);
  const [most] = [...counts].toSorted(
    ([one, many], [other, more]) =>
      more - many || (visible.get(one)?.ItemOrder ?? 0) - (visible.get(other)?.ItemOrder ?? 0),
  );
  return (most && visible.get(most[0])?.ItemName) || "Imported Codes";
}
const codeOfRow = (row: CodeRow): Schemas["ProcedureCode"] => ({
  ProcCode: row.code,
  Descript: row.descript,
  AbbrDesc: row.abbr,
  ...(row.time && { ProcTime: row.time.toUpperCase() }),
  TreatArea: row.area,
  PaintType: row.paint,
  NoBillIns: row.noBillIns,
  IsProsth: row.isProsth,
  IsHygiene: row.isHygiene,
  ...(row.timeUnits > 0 && { CanadaTimeUnits: row.timeUnits }),
});

export interface Plan {
  request: Import;
  adds: number;
  descriptions: number;
  abbreviations: number;
  obsolete: number;
  unchanged: number;
  /** Rows that aren't D codes. */
  others: number;
  /** Removed codes that aren't here. */
  gone: number;
}
/** What the file will do. A code is never deleted, and its words here change only where the file has others. */
export function planOf(rows: readonly CodeRow[], codes: readonly Code[], defs: readonly Def[]): Plan {
  const here = new Map(codes.map((one) => [one.ProcCode, one]));
  const obsolete = defs.find(({ ItemName }) => ItemName === "Obsolete")?.DefNum;
  const Adds: Add[] = [];
  const Changes: Change[] = [];
  const plan = { unchanged: 0, others: 0, gone: 0 };
  for (const row of rows) {
    const code = here.get(row.code);
    if (!/^D\d{4}$/.test(row.code)) plan.others++;
    else if (!code && row.isDeleted) plan.gone++;
    else if (!code)
      Adds.push({ CategoryName: row.category || categoryFor(row.code, codes, defs), Code: codeOfRow(row) });
    else {
      const MoveToObsolete = row.isDeleted && (obsolete === undefined || code.ProcCat !== obsolete);
      const Descript = !row.isDeleted && row.descript !== code.Descript ? row.descript : "";
      const AbbrDesc = !row.isDeleted && !code.AbbrDesc.trim() ? row.abbr : "";
      if (MoveToObsolete || Descript || AbbrDesc)
        Changes.push({
          CodeNum: code.CodeNum,
          ...(MoveToObsolete && { MoveToObsolete }),
          ...(Descript && { Descript }),
          ...(AbbrDesc && { AbbrDesc }),
        });
      else plan.unchanged++;
    }
  }
  return {
    ...plan,
    request: { Source: "Cdt", Adds, Changes },
    adds: Adds.length,
    descriptions: Changes.filter((one) => one.Descript).length,
    abbreviations: Changes.filter((one) => one.AbbrDesc).length,
    obsolete: Changes.filter((one) => one.MoveToObsolete).length,
  };
}

/** New codes come out before the year for which they are: from October 30 on they may be next year's. */
export const isYearEnd = (day: string): boolean => day.slice(5) >= "10-30";

/** N Codes: those without a fee that come with the program. */
export const nCodesImport = (): Import => ({
  Source: "NCodes",
  Adds: nCodes.map(([code, descript, abbr, time, area, noBillIns, paint = "None"]) => ({
    CategoryName: "No Fee",
    Code: codeOfRow({ ...empty, code, descript, abbr, time, area, noBillIns, paint }),
  })),
});
