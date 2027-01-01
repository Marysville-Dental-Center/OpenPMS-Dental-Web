// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import type { Schemas } from "../../../api/types";
import { shortDate } from "../../../ui/dates";
import type { Line } from "./answer";
import { dateLines, subWith, visitLines } from "./dates";

const today = "2026-12-01";
const subscriber = { isDependent: false, name: "Alex Example" };

test("the plan's end goes into its field and every other date into the note, the newest first", () => {
  const given = [
    { Qualifier: "347", DateFrom: "2026-12-31", DateTo: null },
    { Qualifier: "346", DateFrom: "2026-01-01", DateTo: null },
    { Qualifier: "307", DateFrom: "2026-01-01", DateTo: "2026-12-31" },
  ];
  const sub = { DateTerm: null, SubscNote: "Card copied" };
  const lines = dateLines(given, sub, subscriber, today);
  expect(lines[0]?.goes).toEqual({ to: "end", day: "2026-12-31", before: null });
  const line = (what: string) => `As of ${shortDate(today)} - Alex Example: ${what}\n`;
  const begin = line(`Plan Begin, ${shortDate("2026-01-01")}`);
  const both = line(`Eligibility, ${shortDate("2026-01-01")}-${shortDate("2026-12-31")}`);
  const next = subWith(lines, sub);
  expect(next).toEqual({ DateTerm: "2026-12-31", SubscNote: `${both}${begin}Card copied` });
  expect(subWith([], sub)).toBeUndefined();
  // What stands there already isn't offered again.
  expect(dateLines(given, next ?? {}, subscriber, "2027-01-15").map((one) => one.isThere)).toEqual([true, true, true]);
  // A dependent's end isn't the subscription's.
  expect(dateLines(given, sub, { ...subscriber, isDependent: true }, today)[0]?.goes?.to).toBe("note");
});

test("a date that is unknown or can't be read is shown with its reason", () => {
  const lines = dateLines(
    [
      { Qualifier: "ZZZ", DateFrom: "2026-01-01", DateTo: null },
      { Qualifier: "346", DateFrom: null, DateTo: null },
    ],
    {},
    subscriber,
    today,
  );
  expect(lines.map(({ goes }) => goes)).toEqual([null, null]);
  expect(lines.map(({ why }) => why)).toEqual([
    expect.stringContaining("isn't known"),
    expect.stringContaining("no date"),
  ]);
});

const message = { segments: [], component: ":", repetition: "^" };
const visit = (key: string, day: string, { word = "", code = "" } = {}): Line => ({
  key,
  about: "subscriber",
  segment: ["EB", "F", "IND", "", "", "", "", "", "", "", "", "", "", code && `AD:${code}`],
  more: [["DTP", "304", "D8", day], ...(word ? [["MSG", word]] : [])],
});
type Row = Schemas["ProcedureInsuranceHistoryRow"];
const row = (CodeGroupNum: number, more: Partial<Row> = {}): Row => ({
  CodeGroupNum,
  Quadrant: "",
  Description: `Row ${CodeGroupNum}`,
  HistProcCode: `EX00${CodeGroupNum}`,
  HasValidHistProcCode: true,
  Dates: [],
  ...more,
});
const groups = [
  { CodeGroupNum: 1, CodeGroupFixed: "Exam" as const, ProcCodes: "EX001" },
  { CodeGroupNum: 2, CodeGroupFixed: "Prophy" as const, ProcCodes: "EX002-EX004" },
  { CodeGroupNum: 3, CodeGroupFixed: "None" as const, ProcCodes: "EX003" },
  { CodeGroupNum: 4, CodeGroupFixed: "SRP" as const, ProcCodes: "EX004" },
];
const shown = (lines: Line[], rows: Row[]) => visitLines(lines, message, rows, groups, today);

test("a last visit finds its row by the payer's word, by its code, or by the codes of the group", () => {
  const exams = visit("a", "20260302", { word: "BENEFITCLASS=EXAMS" });
  expect(shown([exams], [row(1)])).toMatchObject([
    { row: "1 ", before: null, item: { CodeGroupNum: 1, Quadrant: "", ProcDate: "2026-03-02" } },
  ]);
  expect(shown([visit("a", "20260302", { code: "EX003" })], [row(3)])).toMatchObject([{ row: "3 " }]);
  const cleaning = visit("a", "20260302", { word: "PROPHYLAXIS" });
  expect(shown([cleaning], [row(3)])).toMatchObject([{ row: "3 " }]);
  expect(shown([cleaning], [row(1)])).toMatchObject([{ item: null, why: expect.stringContaining("No row") }]);
  const byQuadrant = visit("a", "20260302", { code: "EX004" });
  expect(shown([byQuadrant], [row(4, { Quadrant: "UL" })])).toMatchObject([
    { item: null, why: expect.stringContaining("quadrants") },
  ]);
});

test("a date that came before moves, and work done here since stays", () => {
  const line = visit("a", "20260302", { code: "EX001" });
  const last = (ProcStatus: "C" | "EO", ProcDate: string) =>
    row(1, { Dates: [{ ProcNum: 31, ProcStatus, ProcDate }] as unknown as Row["Dates"] });
  expect(shown([line], [last("EO", "2025-03-02")])).toMatchObject([{ before: "2025-03-02", item: { ProcNum: 31 } }]);
  const [added] = shown([line], [last("C", "2025-03-02")]);
  expect(added?.item).toEqual({ CodeGroupNum: 1, Quadrant: "", ProcDate: "2026-03-02" });
  expect(shown([line], [last("C", "2026-06-01")])).toMatchObject([{ item: null, why: "It was done here since." }]);
  expect(shown([line], [last("EO", "2026-03-02")])).toMatchObject([{ isThere: true, item: null }]);
  expect(shown([line, { ...line, key: "b" }], [row(1)])).toHaveLength(1);
  expect(shown([visit("a", "20270302", { code: "EX001" })], [row(1)])).toEqual([]);
});
