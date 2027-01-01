// SPDX-License-Identifier: AGPL-3.0-or-later
// A table of a report as people read it: names in place of numbers, the heads of the old windows, a line of sums below each group.
import type { Schemas } from "../../api/types";
import { isPrefOn } from "../../app/lists";
import { shortDate, timeText } from "../../ui/dates";
import type { Column } from "../../ui/grid/arrange";
import type { Names } from "./names";
import { headOf, valueName } from "./words";

type Table = Schemas["ReportTable"];
type ReportColumn = Schemas["ReportColumn"];
type Kind = ReportColumn["Kind"];

export interface Line {
  key: string;
  /** The values in the order of the table's columns; of a line of sums by the column's key. */
  cells: readonly unknown[];
  sums?: { title: string; of: Readonly<Record<string, number>>; isHeading?: boolean };
}

/** The number of a record that has its words in another column, or that nobody needs to read. */
const silent: ReadonlySet<Kind> = new Set<Kind>([
  "Claim",
  "Procedure",
  "Appointment",
  "PayPlan",
  "ClaimPayment",
  "Payment",
  "InsPlan",
  "InsSub",
  "Recall",
  "RefAttach",
  "Transaction",
  "Account",
  "Code",
  "Carrier",
  "Referral",
  "DiscountPlan",
]);
const inner = new Set(["FKey", "LineOrder", "ScreenGroupOrder", "IsFee", "IsNetIncome", "IsOpening"]);
/** Another form of a name that stands there already, for files. */
const again = new Set(["PatientFullName", "GuarantorFullName"]);
/** Only for the work in the list: how procedures go together on a claim. */
const ofWork: Readonly<Record<string, readonly string[]>> = {
  ProcsNotBilled: ["PlaceService", "DiagnosticCodes", "Coverages", "ClaimsMade"],
  // They stand above the entries of each account.
  GeneralLedger: ["Description", "AcctType"],
};
/** What says whose number it is. */
const saidBy: Readonly<Record<string, readonly string[]>> = {
  PatNum: ["Patient", "LName"],
  Guarantor: ["GuarantorName"],
  SubscriberPatNum: ["Subscriber"],
  UserNum: ["UserName"],
};
/** These windows show the patient's number beside the name. */
const withNumber = new Set(["PatPortionUncollected", "PatientsSharingEmail", "FinanceCharge"]);

export function isShown(report: string, { Key, Kind }: ReportColumn, keys: ReadonlySet<string>): boolean {
  if (silent.has(Kind) || inner.has(Key) || ofWork[report]?.includes(Key) || (again.has(Key) && keys.size > 1))
    return false;
  if (Kind === "Number" && Key.endsWith("Num")) return false;
  if (Key === "PatNum" && withNumber.has(report)) return true;
  return !saidBy[Key]?.some((other) => keys.has(other));
}

const money = new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const plain = new Intl.NumberFormat("en-US", { maximumFractionDigits: 6 });
const month = new Intl.DateTimeFormat("en-US", { month: "short", year: "numeric", timeZone: "UTC" });
/** Texts that are codes of the API and not somebody's words. */
const coded = new Set([
  "Type",
  "LinkType",
  "PatStatus",
  "Gender",
  "ClaimType",
  "ClaimStatus",
  "AcctType",
  "PreferRecallMethod",
]);

const clock = (text: string): string => timeText(Number(text.slice(0, 2)) * 60 + Number(text.slice(3, 5)));

function one({ Key, Kind }: ReportColumn, value: unknown, names: Names): string {
  if (value === null || value === undefined) return "";
  switch (Kind) {
    case "Money":
      return money.format(Number(value));
    case "Number":
    case "Count":
    case "Age":
      return plain.format(Number(value));
    case "Percent":
      return `${plain.format(Number(value))}%`;
    case "YesNo":
      return value ? "Yes" : "";
    case "Date":
      return Key === "Month" ? month.format(new Date(`${value}T00:00:00Z`)) : shortDate(String(value));
    // The API writes it with the practice's offset, so the day and the time stand in the text.
    case "DateTime": {
      const text = String(value);
      return `${shortDate(text.slice(0, 10))} ${clock(text.slice(11, 16))}`;
    }
    case "Time":
      return clock(String(value));
    case "Provider":
      return names.provider(Number(value));
    case "Clinic":
      return names.clinic(Number(value));
    case "Definition":
      return names.definition(Number(value));
    case "User":
      return names.user(Number(value));
    case "FeeSchedule":
      return names.feeSchedule(Number(value));
    default:
      return coded.has(Key) ? valueName(Key, String(value)) : String(value);
  }
}

export function textOf(column: ReportColumn, value: unknown, names: Names): string {
  if (column.IsMasked && value === null) return "(masked)";
  return Array.isArray(value)
    ? value
        .map((each) => one(column, each, names))
        .filter(Boolean)
        .join(", ")
    : one(column, value, names);
}

const atRight: ReadonlySet<Kind> = new Set<Kind>(["Money", "Number", "Count", "Percent", "Age"]);
const widths: Partial<Record<Kind, number>> = {
  Money: 104,
  Number: 80,
  Count: 84,
  Percent: 84,
  Age: 52,
  YesNo: 84,
  Date: 92,
  DateTime: 150,
  Time: 80,
  Provider: 90,
  Clinic: 110,
  User: 110,
  Patient: 80,
};
/** Texts that are a few letters. */
const narrow: Readonly<Record<string, number>> = { Surf: 56, ToothNum: 60, ProcCode: 76, State: 56, Zip: 76 };

/** An account by its words. Of several with the same the second is "Checking (2)". */
function accountNames({ Columns, Rows }: Table): (from: number, number: unknown) => string {
  const at = Columns.findIndex(({ Key }) => Key === "Description");
  const counts = new Map<string, number>();
  return (from, number) => {
    const words = String(Rows[from]?.[at] ?? "") || `#${number}`;
    const count = (counts.get(words) ?? 0) + 1;
    counts.set(words, count);
    return count === 1 ? words : `${words} (${count})`;
  };
}

/** A line for each row, and below each group one with its sums. */
export function linesOf(table: Table, names: Names): readonly Line[] {
  const lines = (from: number, count: number): Line[] =>
    table.Rows.slice(from, from + count).map((cells, at) => ({ key: String(from + at), cells }));
  if (!table.GroupBy) return lines(0, table.Rows.length);
  const column = table.Columns.find(({ Key }) => Key === table.GroupBy);
  const all: Line[] = [];
  let from = 0;
  if (column?.Kind === "Account") {
    const nameOf = accountNames(table);
    for (const { Value, Count } of table.Groups) {
      all.push({ key: `account ${from}`, cells: [], sums: { title: nameOf(from, Value), of: {}, isHeading: true } });
      for (const line of lines(from, Count)) all.push(line);
      from += Count;
    }
    return all;
  }
  for (const { Value, Count, Sums } of table.Groups) {
    for (const line of lines(from, Count)) all.push(line);
    from += Count;
    const name = (column && textOf(column, Value, names)) || "None";
    const title = `${name}: ${Count.toLocaleString("en-US")}`;
    all.push({ key: `sum ${from}`, cells: [], sums: { title, of: Sums } });
  }
  return all;
}

export const isSum = (line: Line): boolean => line.sums !== undefined;
/** The name of a group above it. */
export const headingOf = ({ sums }: Line): string | undefined => (sums?.isHeading ? sums.title : undefined);

/** How somebody wants to be reached, with the number for it (RpTreatmentFinder.GetContactText of the Windows app). */
function contactText(cell: (key: string) => unknown, names: Names): string {
  const text = (key: string) => String(cell(key) ?? "");
  const method = text("PreferRecallMethod");
  const byEmail = isPrefOn(names.lists.Prefs, "RecallUseEmailIfHasEmailAddress") && text("Email");
  switch (method) {
    case "None":
      return byEmail || `Hm:${text("HmPhone")}`;
    case "HmPhone":
      return `Hm:${text("HmPhone")}`;
    case "WkPhone":
      return `Wk:${text("WkPhone")}`;
    case "WirelessPh":
      return `Cell:${text("WirelessPhone")}`;
    case "Email":
      return text("Email");
    default:
      return method && valueName("", method);
  }
}

type Adjust = (
  columns: readonly Column<Line>[],
  cellOf: (line: Line, key: string) => unknown,
  names: Names,
) => readonly Column<Line>[];
/** What a window said in its own way. */
const adjusts: Readonly<Record<string, Adjust>> = {
  // The sign of the amount in a word.
  InsPendingSupplementals: (columns, cellOf) =>
    columns.flatMap((column) =>
      column.id === "Amount"
        ? [
            {
              id: "Kind",
              head: "Type",
              width: 90,
              text: (line: Line) => (line.sums ? "" : Number(cellOf(line, "Amount")) < 0 ? "Overpaid" : "Underpaid"),
            },
            column,
          ]
        : [column],
    ),
  // The patient's amount and the family's in one cell, and the address only in files.
  TreatmentFinder: (columns, cellOf, names) =>
    columns
      .filter(({ id }) => !/^Amount.*Family$|^AnnualMaxFamily$|^PatPlanNum$/.test(id))
      .map((column) => {
        if (/^([LF]Name|(Hm|Wk|Wireless)Phone|Email|Address2?|City|State|Zip)$/.test(column.id))
          return { ...column, isExtra: true };
        if (column.id === "PreferRecallMethod") {
          const text = (line: Line) => contactText((key) => cellOf(line, key), names);
          return { ...column, head: "Contact", width: 130, grow: 1, text, sortBy: text };
        }
        if (!/^(AnnualMax|Amount(Used|Pending|Remaining))$/.test(column.id)) return column;
        const part = (line: Line, max: string, key: string, sign: string) =>
          Number(cellOf(line, max) ?? 0) > 0
            ? `${sign}:\u00a0${money.format(Math.max(0, Number(cellOf(line, key) ?? 0)))}`
            : "";
        const text = (line: Line) =>
          [part(line, "AnnualMax", column.id, "I"), part(line, "AnnualMaxFamily", `${column.id}Family`, "F")]
            .filter(Boolean)
            .join(" ");
        return { ...column, width: 100, isWrapped: true, text };
      }),
  // The last row is no account yet.
  BalanceSheet: (columns, cellOf) =>
    columns.map((column) =>
      column.id === "Description"
        ? {
            ...column,
            text: (line: Line) =>
              !line.sums && cellOf(line, "IsNetIncome") ? "Net income of this year" : column.text(line),
          }
        : column,
    ),
  UnfinalizedInsPay: (columns, cellOf) =>
    columns
      .filter(({ id }) => id !== "PatCount")
      .map((column) => {
        if (column.id !== "Patient") return column;
        const text = (line: Line) => {
          const count = Number(cellOf(line, "PatCount"));
          return column.text(line) + (count > 1 ? ` (one of ${count} patients)` : "");
        };
        return { ...column, text, sortBy: text };
      }),
};

/** Their windows begin with the day. */
const datesFirst = new Set([
  "Adjustments",
  "DynamicPayPlanOvercharged",
  "HiddenPaySplits",
  "InsPendingSupplementals",
  "PPOWriteoffs",
  "UnearnedIncome",
  "Writeoffs",
]);

/** `isAll`: also those that only carry a number, for a list that picks its columns itself. */
export function columnsOf(report: string, table: Table, names: Names, isAll = false): readonly Column<Line>[] {
  const keys = new Set(table.Columns.map(({ Key }) => Key));
  const shown = table.Columns.map((column, at) => ({ column, at })).filter(
    ({ column }) => isAll || isShown(report, column, keys),
  );
  const day = datesFirst.has(report) && !isAll ? shown.findIndex(({ column }) => column.Key === "Date") : -1;
  if (day > 0) shown.unshift(...shown.splice(day, 1));
  const hasSums = Object.keys(table.Sums).length > 0;
  const first = shown.find(({ column }) => !column.IsSum)?.column.Key;
  const isText = ({ Key, Kind }: ReportColumn) => Kind === "Text" && narrow[Key] === undefined;
  // Only amounts: then they share the room, and the last one doesn't stand far away from the others.
  const isEven = !shown.some(({ column }) => isText(column));
  const columns = shown.map(({ column, at }): Column<Line> => {
    const { Key, Kind } = column;
    const sum = table.Sums[Key];
    const head = headOf(report, Key);
    return {
      id: Key,
      head,
      // The name of a group stands in the first column.
      width: Math.max(
        narrow[Key] ?? widths[Kind] ?? 130,
        head.length * 7 + 24,
        table.GroupBy && Key === first ? 180 : 0,
      ),
      ...((isEven || isText(column)) && { grow: /Note|Descript|Memo|Comments/.test(Key) ? 2 : 1 }),
      align: atRight.has(Kind) ? "right" : "left",
      text: ({ cells, sums }) => {
        if (!sums) return textOf(column, cells[at], names);
        if (Key === first) return sums.title;
        const its = sums.of[Key];
        return its === undefined ? "" : one(column, its, names);
      },
      sortBy: ({ cells }) => {
        const value = cells[at];
        // A name is sorted by its words and not by its number.
        if (typeof value === "number" && (atRight.has(Kind) || Kind === "Patient")) return value;
        return typeof value === "string" && Kind !== "Text" ? value : textOf(column, value, names);
      },
      ...(hasSums && (Key === first ? { total: "Totals" } : sum !== undefined && { total: one(column, sum, names) })),
    };
  });
  const at = new Map(table.Columns.map(({ Key }, index) => [Key, index]));
  return adjusts[report]?.(columns, ({ cells }, key) => cells[at.get(key) ?? -1], names) ?? columns;
}
