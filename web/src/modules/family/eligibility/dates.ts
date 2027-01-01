// SPDX-License-Identifier: AGPL-3.0-or-later
// The dates of a payer's answer and where they go: the plan's end, the subscriber's note, and the insurance history.
import type { Operations, Schemas } from "../../../api/types";
import type { ListRows } from "../../../app/lists";
import { type Day, shortDate } from "../../../ui/dates";
import { rowKey } from "../insurance/history-dates";
import { dateName, type Line, lastVisitOf } from "./answer";
import { dates } from "./codes";
import type { About } from "./rule";
import { at, type Message, partAt } from "./x12";

// ---- The dates of the coverage ----

type Given = Schemas["EtransBenefitAnswer"]["SubscriberDates"][number];
type Sub = { DateTerm?: Day | null; SubscNote?: string };

export interface DateLine {
  key: string;
  what: string;
  value: string;
  /** Into the field Effective To, or a line at the beginning of the subscriber's note. */
  goes: { to: "end"; day: Day; before: Day | null } | { to: "note"; text: string } | null;
  /** It stands there already. */
  isThere: boolean;
  why: string | null;
}

const real = (day: Day | null | undefined): Day | null => (day && day >= "1880" ? day : null);

export function dateLines(
  given: readonly Given[],
  sub: Sub,
  { isDependent, name }: Pick<About, "isDependent" | "name">,
  today: Day,
): readonly DateLine[] {
  return given.map(({ Qualifier, DateFrom, DateTo }, place) => {
    const what = dateName(Qualifier);
    const from = real(DateFrom);
    const value = from ? [from, real(DateTo)].filter(Boolean).map(shortDate).join("-") : "";
    const line = { key: `date ${place}`, what, value, goes: null, isThere: false, why: null };
    if (!from) return { ...line, value: "Not read", why: "The answer has no date there that can be read." };
    if (Qualifier === "347" && !isDependent) {
      const before = real(sub.DateTerm);
      return { ...line, goes: { to: "end", day: from, before }, isThere: before === from };
    }
    if (!Object.hasOwn(dates, Qualifier)) return { ...line, why: "What date it is isn't known here." };
    const says = `${name}: ${what}, ${value}`;
    const text = `As of ${shortDate(today)} - ${says}\n`;
    return { ...line, goes: { to: "note", text }, isThere: (sub.SubscNote ?? "").includes(says) };
  });
}

/** What the subscription gets, or nothing. The newest stands first in the note, as in the Windows app. */
export function subWith(taken: readonly DateLine[], sub: Sub): Sub | undefined {
  let next: Sub = {};
  for (const { goes } of taken) {
    if (goes?.to === "end") next = { ...next, DateTerm: goes.day };
    if (goes?.to === "note") next = { ...next, SubscNote: goes.text + (next.SubscNote ?? sub.SubscNote ?? "") };
  }
  return Object.keys(next).length > 0 ? next : undefined;
}

// ---- The last visits, for the insurance history ----

type Row = Schemas["ProcedureInsuranceHistoryRow"];
type Group = Pick<ListRows["CodeGroups"], "CodeGroupNum" | "CodeGroupFixed" | "ProcCodes">;
export type Item = Operations["saveProcedureInsuranceHistory"]["Body"]["Items"][number];

/** The four words of a payer that stand for a group of codes. */
const classes: Readonly<Record<string, Group["CodeGroupFixed"]>> = {
  "BITEWING X-RAYS": "BW",
  EXAMS: "Exam",
  "FULL MOUTH/PANOREX": "PanoFMX",
  PROPHYLAXIS: "Prophy",
};

const isIn = (code: string, codes: string): boolean =>
  codes.split(",").some((part) => {
    const [from = "", to = from] = part.trim().toUpperCase().split("-");
    const upper = code.toUpperCase();
    return from !== "" && upper.length === from.length && from <= upper && upper <= to;
  });

/** The row that a last visit is of: by the payer's word for it, then by its code, then by the codes of the group. */
function rowFor(line: Line, message: Message, rows: readonly Row[], groups: readonly Group[]): Row | { why: string } {
  const said = at(line.more.find((one) => one[0] === "MSG") ?? [], 1);
  const fixed = classes[said.toUpperCase().replace("BENEFITCLASS=", "")];
  const code = partAt(line.segment, 13, 2, message);
  const byNum = (row: Row) => groups.find((one) => one.CodeGroupNum === row.CodeGroupNum);
  const ofClass = fixed ? rows.filter((row) => byNum(row)?.CodeGroupFixed === fixed) : [];
  const ofCode = code ? rows.filter((row) => row.HistProcCode.trim().toUpperCase() === code.toUpperCase()) : [];
  const isNamed = ofClass.length > 0 || ofCode.length > 0;
  const codes = fixed && !isNamed ? (groups.find((one) => one.CodeGroupFixed === fixed)?.ProcCodes ?? "") : "";
  const inClass = codes ? rows.filter((row) => row.HistProcCode.trim() && isIn(row.HistProcCode.trim(), codes)) : [];
  const all = [...ofClass, ...ofCode, ...inClass];
  const found = all.find((row) => row.Quadrant === "");
  if (found) return found;
  return {
    why:
      all.length > 0
        ? "The insurance history keeps this by quadrants, and the answer names none."
        : "No row of the insurance history is for this.",
  };
}

export interface VisitLine {
  key: string;
  /** Of the row, so that only one date goes there. */
  row: string | null;
  what: string;
  day: Day;
  before: Day | null;
  item: Item | null;
  isThere: boolean;
  why: string | null;
}

export function visitLines(
  lines: readonly Line[],
  message: Message,
  rows: readonly Row[],
  groups: readonly Group[],
  today: Day,
): readonly VisitLine[] {
  const seen = new Set<string>();
  return lines.flatMap((line): VisitLine[] => {
    const day = lastVisitOf(line, today);
    if (!day) return [];
    const said = at(line.more.find((one) => one[0] === "MSG") ?? [], 1).replace(/^BENEFITCLASS=/i, "");
    const code = partAt(line.segment, 13, 2, message);
    const name = [said, code].filter(Boolean).join(" ") || "Without a name";
    const found = rowFor(line, message, rows, groups);
    const nothing = { key: `visit ${line.key}`, what: name, day, before: null, item: null, isThere: false };
    if ("why" in found) return [{ ...nothing, row: null, why: found.why }];
    const row = rowKey(found);
    // Two lines of the answer that say the same are one.
    if (seen.has(`${row} ${day}`)) return [];
    seen.add(`${row} ${day}`);
    const [last] = found.Dates;
    const before = last?.ProcDate ?? null;
    const shown = { ...nothing, row, what: found.Description, before, why: null };
    if (before === day) return [{ ...shown, isThere: true }];
    if (last?.ProcStatus === "C" && before && before > day) return [{ ...shown, why: "It was done here since." }];
    const isMoved = last !== undefined && last.ProcStatus !== "C";
    if (!isMoved && !found.HasValidHistProcCode)
      return [{ ...shown, why: "The code group has no valid History Proc Code. Set it in Setup, Chart, Code Groups." }];
    const item: Item = {
      CodeGroupNum: found.CodeGroupNum,
      Quadrant: found.Quadrant,
      ...(isMoved && { ProcNum: last.ProcNum }),
      ProcDate: day,
    };
    return [{ ...shown, item }];
  });
}
