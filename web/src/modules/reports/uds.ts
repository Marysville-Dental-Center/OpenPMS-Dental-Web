// SPDX-License-Identifier: AGPL-3.0-or-later
// The dental service lines of the UDS+ report: how the practice keeps them (UdsPlusLineMap of the Windows app), and the file with a row for
// each patient, visit and line (RpUdsPlus.ToCsv).
import type { Schemas } from "../../api/types";

export interface UdsLine {
  line: string;
  service: string;
  codes: string;
}

export const empty: UdsLine = { line: "", service: "", codes: "" };

/** The lines of Table 6A by number and name. The practice enters the codes, and checks all of it against the manual of its year. */
export const table6A: readonly UdsLine[] = [
  ["27", "Emergency services"],
  ["28", "Oral exams"],
  ["29", "Prophylaxis, adult or child"],
  ["30", "Sealants"],
  ["31", "Fluoride treatment, adult or child"],
  ["32", "Restorative services"],
  ["33", "Oral surgery (extractions and other surgical procedures)"],
  ["34", "Rehabilitative services (endodontics, periodontics, prosthodontics, orthodontics)"],
].map(([line = "", service = ""]) => ({ line, service, codes: "" }));

/** By any spelling of the key, as the Windows app reads it. */
function textIn(one: object, name: string): string {
  const value = Object.entries(one).find(([key]) => key.toLowerCase() === name)?.[1];
  return value === null || value === undefined ? "" : String(value).trim();
}

/** The lines as they are kept; `null` when nobody can read them. */
export function readLines(stored: string): readonly UdsLine[] | null {
  if (!stored.trim()) return [];
  let read: unknown;
  try {
    read = JSON.parse(stored);
  } catch {
    return null;
  }
  if (typeof read !== "object" || read === null) return null;
  const all: unknown = Array.isArray(read)
    ? read
    : (Object.entries(read).find(([key]) => key.toLowerCase() === "lines")?.[1] ?? []);
  if (!Array.isArray(all) || all.some((one) => typeof one !== "object" || one === null || Array.isArray(one)))
    return null;
  return all.map((one: object) => ({
    line: textIn(one, "line"),
    service: textIn(one, "description"),
    codes: textIn(one, "codes"),
  }));
}

const trimmed = ({ line, service, codes }: UdsLine): UdsLine => ({
  line: line.trim(),
  service: service.trim(),
  codes: codes.trim(),
});
/** A row that was left empty is no line. */
export const filled = (lines: readonly UdsLine[]): readonly UdsLine[] =>
  lines.map(trimmed).filter(({ line, service, codes }) => line || service || codes);

export const storedOf = (lines: readonly UdsLine[]): string =>
  lines.length === 0
    ? ""
    : JSON.stringify({
        Lines: lines.map(({ line, service, codes }) => ({ Line: line, Description: service, Codes: codes })),
      });

/** What is wrong with the codes of a line, in words. */
function codeFaults(codes: string): readonly string[] {
  return codes
    .split(/[,;\s]+/)
    .filter(Boolean)
    .flatMap((typed) => {
      const code = typed.toUpperCase();
      if (code.endsWith("*")) {
        const start = code.replace(/\*+$/, "");
        return start === "" || start.includes("*") ? [`"${typed}" needs the start of a code before the asterisk.`] : [];
      }
      if (code.includes("*")) return [`"${typed}": an asterisk is only allowed at the end.`];
      const [from = "", to = "", ...others] = code.split("-");
      return others.length === 0 && from && from.length === to.length && from > to
        ? [`"${typed}": the range starts after it ends.`]
        : [];
    });
}

export interface LineFaults {
  line?: string;
  codes?: string;
}
/** For each line what is wrong in it. */
export function faultsIn(lines: readonly UdsLine[]): readonly LineFaults[] {
  const seen = new Set<string>();
  return lines.map(({ line: typed, codes }) => {
    const line = typed.trim().toLowerCase();
    const isTwice = seen.has(line);
    seen.add(line);
    const wrong = codeFaults(codes);
    return {
      ...(!line ? { line: "Enter the line." } : isTwice && { line: "This line is listed twice." }),
      ...(wrong.length > 0 && { codes: wrong.join(" ") }),
    };
  });
}

/** Those of Table 6A that aren't there yet. */
export const missing6A = (lines: readonly UdsLine[]): readonly UdsLine[] =>
  table6A.filter(({ line }) => !lines.some((one) => one.line.trim().toLowerCase() === line.toLowerCase()));

const insurances: Readonly<Record<string, string>> = {
  None: "None/Uninsured",
  Medicaid: "Medicaid/CHIP",
  Medicare: "Medicare",
  MedicareAndMedicaid: "Dually Eligible (Medicare and Medicaid)",
  OtherPublic: "Other Public",
  Private: "Private",
};
const heads =
  "PatNum,DateOfBirth,Sex,Zip,Race,RaceCodes,Ethnicity,EthnicityCodes,PreferredLanguage,InsuranceType,InsuranceFilingCode,VisitDate,ProcCodes,UdsLine,UdsService";

const field = (text: string): string =>
  /[,"\r\n]/.test(text) || text.trim() !== text ? `"${text.replaceAll('"', '""')}"` : text;

type Table = Schemas["ReportTable"];
/** The values of a row by the name of their column. */
export function recordsOf({ Columns, Rows }: Table): readonly Readonly<Record<string, unknown>>[] {
  return Rows.map((cells) => Object.fromEntries(Columns.map(({ Key }, at) => [Key, cells[at]])));
}
export const textAt = (row: Readonly<Record<string, unknown>>, key: string): string => String(row[key] ?? "");

const declined = "Declined to specify";
/** These codes are no codes of the list, so they have the words of the report. */
const own: Readonly<Record<string, string>> = {
  "ASKU-RACE": declined,
  "ASKU-ETHNICITY": declined,
  "MULTI-RACE": "Multiracial",
};
/** The words that the list of race codes of the practice may lack. */
const usual: Readonly<Record<string, string>> = {
  "1002-5": "American Indian or Alaska Native",
  "2028-9": "Asian",
  "2054-5": "Black or African American",
  "2076-8": "Native Hawaiian or Other Pacific Islander",
  "2106-3": "White",
  "2131-1": "Other Race",
  "2135-2": "Hispanic or Latino",
  "2186-5": "Not Hispanic or Latino",
};
const nameOf = (code: string, words: string): string =>
  own[code.trim().toUpperCase()] ?? (words.trim() || usual[code.trim()] || code.trim());

/** The file of the visits, as the Windows app writes it. */
export function visitsFile(visits: Table): string {
  const rows = recordsOf(visits).map((row) => {
    const list = (key: string) => ((row[key] as readonly string[] | null) ?? []).map(String);
    const named = (names: string, codes: string) => {
      const words = list(names);
      return list(codes)
        .map((code, at) => nameOf(code, words[at] ?? ""))
        .join("; ");
    };
    return [
      textAt(row, "PatNum"),
      textAt(row, "PatientBirthdate"),
      textAt(row, "Gender"),
      textAt(row, "Zip").trim(),
      named("Races", "RaceCodes"),
      list("RaceCodes").join("; "),
      named("Ethnicities", "EthnicityCodes"),
      list("EthnicityCodes").join("; "),
      textAt(row, "Language").trim(),
      insurances[textAt(row, "InsuranceType")] ?? textAt(row, "InsuranceType"),
      textAt(row, "InsuranceFilingCode"),
      textAt(row, "Date"),
      list("ProcCodes").join(";"),
      textAt(row, "Line"),
      textAt(row, "Service"),
    ];
  });
  return [heads, ...rows.map((cells) => cells.map(field).join(","))].map((line) => `${line}\r\n`).join("");
}

export const fileName = (from: string, to: string): string =>
  `UdsPlusDental_${from.replaceAll("-", "")}_${to.replaceAll("-", "")}.csv`;
