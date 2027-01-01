// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import type { Schemas } from "../../../api/types";
import { cell, ownTabs, runGraph } from "../made-up/graphs.mjs";
import { bounds, every, fullValue, label, partName, shortValue, steps } from "./scale";
import { drawn, pointsOf, questionsOf, type ReportName, reportsOf } from "./series";
import { fitting, type Graph, newGraph, readGraph, type Span, spanOf, writeGraph } from "./settings";
import { change, defaults, freeName, graphAt, moved, put, readTabs, withoutLine, writeTabs } from "./tabs";
import { aboutGraph } from "./words";

const today = "2027-01-13";
const names = { provider: (number: number) => `P${number}`, clinic: (number: number) => `C${number}` };

test("the days of each quick range", () => {
  const of = (span: Span) => Object.values(spanOf({ span, from: "2026-02-03", to: "2026-02-09" }, today));
  expect(of("Last 12 Months")).toEqual(["2026-01-01", "2026-12-31"]);
  expect(of("Last 30 Days")).toEqual(["2026-12-14", today]);
  expect(of("This Week")).toEqual(["2027-01-10", "2027-01-16"]);
  expect(of("Previous Week")).toEqual(["2027-01-03", "2027-01-09"]);
  expect(of("Previous Month")).toEqual(["2026-12-01", "2026-12-31"]);
  expect(of("Previous Year")).toEqual(["2026-01-01", "2026-12-31"]);
  expect(of("This Year")).toEqual(["2027-01-01", "2027-12-31"]);
  expect(of("This Month")).toEqual(["2027-01-01", "2027-01-31"]);
  expect(of("Month To Date")).toEqual(["2027-01-01", today]);
  expect(of("Week To Date")).toEqual(["2027-01-10", today]);
  expect(of("Year To Date")).toEqual(["2027-01-01", today]);
  expect(of("Last 7 Days")).toEqual(["2027-01-06", today]);
  expect(of("Last 365 Days")).toEqual(["2026-01-13", today]);
  expect(of("Custom")).toEqual(["2026-02-03", "2026-02-09"]);
});

test("a cell of the Windows app is read, and written so that it reads it again", () => {
  const { CellSettings = "" } = cell(
    0,
    0,
    "BrokenApptGraph",
    { Title: "Missed", QtyType: 1, GroupByType: 3, QuickRangePref: 1, DateFrom: "2026-02-03T00:00:00", DateTo: "" },
    { CurRunFor: 2, AdjTypeDefNum: 9311, CurGrouping: 1 },
  );
  const graph = readGraph("BrokenApptGraph", CellSettings);
  expect(graph).toMatchObject({
    title: "Missed",
    values: "count",
    by: "weeks",
    span: "Custom",
    from: "2026-02-03",
    broken: "adjustments",
    adjType: 9311,
    split: "clinic",
  });
  const again = JSON.parse(writeGraph({ ...graph, to: "2026-02-09", form: "areas" }, today));
  expect(JSON.parse(again.GraphJson)).toMatchObject({
    Title: "Missed",
    SeriesType: 15,
    GroupByType: 3,
    DateFrom: "2026-02-03T00:00:00",
    DateTo: "2026-02-09T00:00:00",
  });
  // What only that app knows stays.
  expect(JSON.parse(again.FilterJson)).toMatchObject({ CurRunFor: 2, AdjTypeDefNum: 9311, HQGrouping: 0 });
  // What can't be read is as in a new one.
  for (const text of ["", "{", "[]", '{"GraphJson":"3"}'])
    expect(readGraph("IncomeGraph", text)).toMatchObject({ title: "Income", span: "Last 12 Months", form: "line" });
});

test("what doesn't go together is put right", () => {
  const broken = newGraph("BrokenApptGraph", { broken: "procedures", values: "money" });
  expect(fitting(broken).values).toBe("money");
  expect(fitting({ ...broken, broken: "appointments" }).values).toBe("count");
  const owed = newGraph("AccountsReceivableGraph", { by: "days", breakdown: "all" });
  expect(fitting(owed)).toMatchObject({ by: "months", breakdown: "none" });
});

const reportOf = (name: ReportName): Schemas["ReportTable"] => {
  const [table] = runGraph(name, { DateFrom: "2026-01-01", DateTo: "2026-12-31" }, today).Tables;
  if (!table) throw new Error(name);
  return table;
};
const table = (columns: string, Rows: unknown[][]) =>
  ({
    ...reportOf("Graph.NewPatients"),
    Columns: columns.split(" ").map((Key) => ({ Key })),
    Rows,
  }) as Schemas["ReportTable"];

test("which reports a graph needs, and one question for graphs of the same kind", () => {
  const production = newGraph("ProductionGraph");
  const { sources } = production;
  expect(reportsOf(production)).toEqual(["Graph.CompletedProcs", "Graph.WriteOffs", "Graph.Adjustments"]);
  const only: Graph = { ...production, sources: { ...sources, writeOffs: false, adjustments: false } };
  expect(reportsOf(only)).toEqual(["Graph.CompletedProcs", "Graph.WriteOffs"]);
  const days = newGraph("ProductionGraph", { span: "Last 30 Days", by: "days" });
  const weeks = newGraph("NewPatientsGraph", { by: "weeks" });
  const questions = questionsOf([production, days, weeks], today);
  expect(questions.get("Graph.CompletedProcs")).toEqual({ from: "2026-01-01", to: today });
  // Whole weeks, as the first and the last one reach over the year.
  expect(questions.get("Graph.NewPatients")).toEqual({ from: "2025-12-28", to: "2027-01-02" });
});

test("write-offs of capitation count with the procedures, and the others by themselves", () => {
  const rows = table("Date ProvNum IsCapitation Amount", [
    ["2026-03-02", 1, true, -10],
    ["2026-03-02", 1, false, -5],
  ]);
  const graph = newGraph("ProductionGraph");
  const values = (more: Partial<Graph["sources"]>) =>
    pointsOf({ ...graph, sources: { ...graph.sources, ...more } }, "Graph.WriteOffs", rows).map(({ value }) => value);
  expect(values({})).toEqual([-10, -5]);
  expect(values({ procedures: false })).toEqual([-5]);
  expect(values({ writeOffs: false })).toEqual([-10]);
});

const point = (day: string, provider: number, value: number) => ({ day, provider, clinic: provider, value });

test("the largest stand by themselves and the others together", () => {
  const graph = newGraph("IncomeGraph", { breakdown: "top", top: 2 });
  const points = [
    point("2026-01-31", 1, 10.1),
    point("2026-02-01", 1, 20.2),
    point("2026-02-28", 2, 50),
    point("2026-03-01", 3, 5),
    point("2026-03-09", 4, 7),
    point("2027-01-01", 4, 999),
  ];
  const { parts, series } = drawn(graph, points, today, names);
  expect(parts).toHaveLength(12);
  expect(series.map(({ name, sum }) => [name, sum])).toEqual([
    ["P2", 50],
    ["P1", 30.3],
    ["All Other", 12],
  ]);
  expect(series[1]?.values.slice(0, 3)).toEqual([10.1, 20.2, 0]);
  // One that is switched off keeps its place: nobody comes in for it.
  const less = drawn(graph, points, today, names, new Set([2]));
  expect(less.series.map(({ name }) => name)).toEqual(["P1", "All Other"]);
  expect(less.hidden.map(({ name }) => name)).toEqual(["P2"]);
  expect(drawn(graph, points, today, names, new Set(["others" as const])).series).toHaveLength(2);
  const all = drawn({ ...graph, breakdown: "none" }, points, today, names).series;
  expect(all.map(({ name, sum }) => [name, sum])).toEqual([["All", 92.3]]);
  expect(drawn({ ...graph, breakdown: "percent", top: 30 }, points, today, names).series).toHaveLength(3);
  expect(drawn({ ...graph, breakdown: "all" }, points, today, names).series).toHaveLength(4);
  const byClinic = drawn({ ...graph, split: "clinic" }, [point("2026-01-02", 0, 3)], today, names);
  expect(byClinic.series[0]?.name).toBe("Unassigned");
});

test("what is owed isn't added up over a year, and all time begins with the first day", () => {
  const owed = newGraph("AccountsReceivableGraph", { by: "years", span: "All Time" });
  const points = [point("2026-12-31", 0, 300), point("2025-11-30", 0, 100), point("2025-12-31", 0, 200)];
  const { parts, series } = drawn(owed, points, today, names);
  expect(parts).toEqual(["2025-01-01", "2026-01-01"]);
  expect(series[0]?.values).toEqual([200, 300]);
  expect(drawn(owed, [], today, names).series).toEqual([]);
});

test("the numbers at the side", () => {
  expect(steps({ least: 0, most: 86_120 }, "money")).toEqual([0, 30_000, 60_000, 90_000]);
  expect(steps({ least: 0, most: 3 }, "count")).toEqual([0, 1, 2, 3]);
  expect(steps({ least: -40, most: 100 }, "money")).toEqual([-50, 0, 50, 100]);
  expect(steps({ least: 0, most: 0 }, "count")[0]).toBe(0);
  expect([shortValue(90_000, "money"), shortValue(-5_000, "money"), shortValue(1_250, "count")]).toEqual([
    "$90K",
    "-$5K",
    "1.3K",
  ]);
  expect(fullValue(86120.5, "money")).toBe("$86,120.50");
  const stack = drawn(
    newGraph("IncomeGraph", { breakdown: "all" }),
    [point("2026-01-01", 1, 10), point("2026-01-01", 2, 5), point("2026-01-01", 3, -4)],
    today,
    names,
  );
  expect(bounds(stack, "stacked")).toEqual({ least: -4, most: 15 });
  expect(bounds(stack, "line")).toEqual({ least: -4, most: 10 });
});

test("the days below it", () => {
  expect([label("2026-12-01", "2026-11-01", "months"), label("2027-01-01", "2026-12-01", "months")]).toEqual([
    "Dec",
    "Jan '27",
  ]);
  expect([label("2026-12-09", undefined, "days"), label("2026-01-01", undefined, "years")]).toEqual(["Dec 9", "2026"]);
  expect([partName("2026-12-06", "weeks"), partName("2026-12-01", "months")]).toEqual([
    "Week of 12/06/2026",
    "Dec 2026",
  ]);
  expect([every(12, 300, 44), every(365, 300, 56), every(0, 300, 44)]).toEqual([2, 73, 1]);
});

test("tabs are read and written, and what nobody changed goes back as it came", () => {
  const stored = ownTabs();
  const [tab] = readTabs(stored);
  if (!tab) throw new Error("no tab");
  const placed = graphAt(tab, 0, 1);
  if (!placed) throw new Error("no graph");
  const next = change(tab, placed, { ...placed.graph, title: "Other" });
  const { Items } = writeTabs([next], today);
  const before = (stored.Items[0] as unknown as (typeof Items)[number]).Cells;
  expect(Items[0]).toMatchObject({ DashboardTabName: "Income by provider", DashboardRows: 2, DashboardColumns: 2 });
  const at = (row: number, column: number) =>
    Items[0]?.Cells.find(({ CellRow, CellColumn }) => CellRow === row && CellColumn === column);
  expect(at(0, 0)?.CellSettings).toBe(before[0]?.CellSettings);
  expect(at(0, 1)?.CellSettings).toContain("Other");
});

test("graphs are moved, and rows and columns go with what is in them", () => {
  const [practice] = defaults(false);
  if (!practice) throw new Error("no tab");
  expect(defaults(true).map(({ name }) => name)).toEqual(["Practice Defaults", "Clinic Defaults", "Provider Defaults"]);
  const first = practice.placed[0];
  if (!first) throw new Error("no graph");
  expect(moved(practice, first, "Left")).toBeNull();
  const swapped = moved(practice, first, "Right");
  expect(swapped && graphAt(swapped, 0, 0)?.graph.title).toBe("Income - Last 12 Months");
  const less = withoutLine(practice, "column", 0);
  expect([less.columns, less.placed.length, graphAt(less, 1, 0)?.graph.title]).toEqual([
    2,
    4,
    "New Patients - Last 12 Months",
  ]);
  const one = { name: "Tab 1", rows: 1, columns: 1, placed: [] };
  expect(withoutLine(one, "row", 0)).toBe(one);
  expect(freeName([one])).toBe("Tab 2");
  expect(put(put(one, 0, 0, newGraph("IncomeGraph")), 0, 0, newGraph("NewPatientsGraph")).placed).toHaveLength(1);
});

test("what a graph shows, in words", () => {
  const words = (graph: Graph) => aboutGraph(graph, () => "Missed visit");
  expect(words(newGraph("ProductionGraph"))).toBe("Completed procedures, adjustments, write-offs, by month");
  expect(words(newGraph("IncomeGraph", { breakdown: "all", by: "days" }))).toBe(
    "Patient payments, insurance payments, by provider, by day",
  );
  expect(words(newGraph("AccountsReceivableGraph"))).toBe("At the end of each month");
  expect(words(newGraph("BrokenApptGraph", { broken: "adjustments" }))).toBe("Adjustments: Missed visit, by month");
});
