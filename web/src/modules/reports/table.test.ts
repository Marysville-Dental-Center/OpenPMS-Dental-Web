// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import type { Schemas } from "../../api/types";
import { asCsv, asText } from "./file";
import { run } from "./made-up/runs.mjs";
import type { Names } from "./names";
import { printed } from "./output";
import { columnsOf, linesOf, textOf } from "./table";

const names = {
  provider: (one: number) => `DR${one}`,
  clinic: (one: number) => `C${one}`,
  definition: (one: number) => ({ 9302: "Check", 9303: "Cash" })[one] ?? "?",
  user: String,
  feeSchedule: String,
} as unknown as Names;

type Table = Schemas["ReportTable"];
type Kind = Schemas["ReportColumnKind"];
const column = (Key: string, Kind: Kind, more = {}) => ({
  Key,
  Kind,
  IsList: false,
  IsSum: false,
  IsMasked: false,
  ...more,
});
const made = (Columns: Table["Columns"], Rows: Table["Rows"], more: Partial<Table> = {}): Table => ({
  Key: "T",
  Columns,
  Rows,
  RowsNext: null,
  Count: Rows.length,
  Sums: {},
  GroupBy: null,
  Groups: [],
  ...more,
});

test("each kind of value as people read it", () => {
  const text = (kind: Kind, value: unknown, key = "X") => textOf(column(key, kind), value, names);
  expect(text("Money", -1234.5)).toBe("-1,234.50");
  expect(text("Date", "2027-01-05")).toBe("01/05/2027");
  expect(text("Date", "2027-01-01", "Month")).toBe("Jan 2027");
  // The practice's time stands in the text, wherever the computer is.
  expect(text("DateTime", "2026-03-10T14:05:00-07:00")).toBe("03/10/2026 2:05 PM");
  expect(text("Time", "08:30:00")).toBe("8:30 AM");
  expect(text("Percent", 62.5)).toBe("62.5%");
  expect([text("YesNo", true), text("YesNo", false)]).toEqual(["Yes", ""]);
  expect(text("Provider", null)).toBe("");
  expect(text("Text", "PatientPayment", "Type")).toBe("Patient Payment");
  expect(text("Text", "PatientPayment", "Note")).toBe("PatientPayment");
  expect(textOf(column("X", "Provider", { IsList: true }), [1, 2], names)).toBe("DR1, DR2");
  expect(textOf(column("X", "Date", { IsMasked: true }), null, names)).toBe("(masked)");
});

test("numbers of records don't show where a name says it", () => {
  const shown = (report: string, ...keys: [string, Kind][]) =>
    columnsOf(
      report,
      made(
        keys.map(([key, kind]) => column(key, kind)),
        [],
      ),
      names,
    ).map(({ head }) => head);
  expect(
    shown("Procedures", ["PatNum", "Patient"], ["Patient", "Text"], ["ProcNum", "Procedure"], ["RxNum", "Number"]),
  ).toEqual(["Patient"]);
  expect(shown("PresentedTreatmentProd", ["PatNum", "Patient"])).toEqual(["Pat Num"]);
  expect(shown("PatPortionUncollected", ["PatNum", "Patient"], ["Patient", "Text"])).toHaveLength(2);
  // The same column has the name that its own window gives it.
  expect(shown("ProviderPayroll", ["Adjustment", "Money"])).toEqual(["Prod Adj"]);
  expect(shown("Adjustments", ["Adjustment", "Money"])).toEqual(["Adjustment"]);
});

const payments = () => run("Payments", { DateFrom: "2026-12-31" }, "2027-01-12")?.Tables[1] as Table;

test("below each group stands its sum, and below all the total", () => {
  const table = payments();
  const columns = columnsOf("Payments", table, names);
  const lines = linesOf(table, names);
  const sums = lines.filter(({ sums }) => sums);
  expect(lines).toHaveLength(11);
  expect(lines[5]).toBe(sums[0]);
  expect(sums.map((line) => columns.map(({ text }) => text(line)).filter(Boolean))).toEqual([
    ["Check: 5", "272.50"],
    ["Cash: 4", "348.50"],
  ]);
  expect(columns.map(({ total }) => total).filter(Boolean)).toEqual(["Totals", "621.00"]);
  expect(new Set(lines.map(({ key }) => key)).size).toBe(lines.length);
});

test("a file has every row, and nothing in it that a spreadsheet would run", () => {
  const table = made(
    [column("Note", "Text"), column("Amount", "Money")],
    [
      ['=HYPERLINK("x")', 1234.5],
      ["two\r\nlines, and a\ttab", -3],
      ["@sum", null],
    ],
    { Sums: { Amount: 1231.5 } },
  );
  const sheet = { title: "T", columns: columnsOf("X", table, names), lines: linesOf(table, names) };
  expect(asCsv([sheet]).split("\r\n")).toEqual([
    '"Note","Amount"',
    `"'=HYPERLINK(""x"")",1234.50`,
    '"two lines, and a tab",-3.00',
    `"'@sum",""`,
    '"Totals",1231.50',
    "",
  ]);
  expect(asText([sheet]).split("\r\n")[1]).toBe(`'=HYPERLINK("x")\t1,234.50`);
  // With several tables each has its name.
  expect(asCsv([sheet, { ...sheet, title: "Second" }])).toMatch(/^T\r\n[\s\S]*\r\n\r\nSecond\r\n/);
});

test("the audit trail has words of their own for some reports that are printed", () => {
  expect(printed("TreatmentFinder")).toEqual({ Kind: "TreatmentFinderList" });
  expect(printed("AgingAR")).toEqual({ Kind: "Report", Report: "AgingAR" });
});

test("a list whose window begins with the day does so here", () => {
  const one = made([column("PatNum", "Patient"), column("Patient", "Text"), column("Date", "Date")], []);
  const ids = (report: string) => columnsOf(report, one, names).map(({ id }) => id);
  expect(ids("Adjustments")).toEqual(["Date", "Patient"]);
  expect(ids("ProcOverpaid")).toEqual(["Patient", "Date"]);
});
