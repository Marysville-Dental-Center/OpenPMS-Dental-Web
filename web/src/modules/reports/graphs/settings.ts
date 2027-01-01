// SPDX-License-Identifier: AGPL-3.0-or-later
// A graph of Graphic Reports and how it is kept: two texts of JSON in a third, with numbers for the choices, as the Windows app writes them
// (GraphQuantityOverTime, GraphQuantityOverTimeFilter, ODGraph). What this page doesn't know stays as it was.
import type { Schemas } from "../../../api/types";
import { addDays, addMonths, type Day, weekday } from "../../../ui/dates";
import type { Range } from "../period";

export type CellType = Schemas["DashboardCellType"];

/** Each choice by the number that is kept of it. */
const kept = {
  values: { money: 0, count: 1 },
  form: { line: 3, columns: 10, stacked: 11, areas: 15 },
  by: { years: 1, months: 2, weeks: 3, days: 4 },
  legend: { bottom: 0, left: 1, none: 2 },
  breakdown: { all: 0, none: 1, top: 2, percent: 3 },
  span: {
    "All Time": 0,
    Custom: 1,
    "This Week": 2,
    "Week To Date": 3,
    "This Month": 4,
    "Month To Date": 5,
    "This Year": 6,
    "Year To Date": 7,
    "Previous Week": 8,
    "Previous Month": 9,
    "Previous Year": 10,
    "Last 7 Days": 11,
    "Last 30 Days": 12,
    "Last 365 Days": 13,
    "Last 12 Months": 14,
  },
  split: { provider: 0, clinic: 1 },
  broken: { appointments: 0, procedures: 1, adjustments: 2 },
  code: { missed: 1, canceled: 2, both: 3 },
} as const;
type Kept = typeof kept;
type One<Name extends keyof Kept> = keyof Kept[Name];

export type Values = One<"values">;
export type Form = One<"form">;
export type By = One<"by">;
export type Legend = One<"legend">;
export type Breakdown = One<"breakdown">;
export type Span = One<"span">;
export type Split = One<"split">;
export type Broken = One<"broken">;
export type BrokenCode = One<"code">;

export const spans = Object.keys(kept.span) as readonly Span[];

export interface Graph {
  type: CellType;
  title: string;
  /** A line of the practice's own below it. */
  subtitle: string;
  values: Values;
  form: Form;
  by: By;
  legend: Legend;
  breakdown: Breakdown;
  /** How many series, or how many in a hundred. */
  top: number;
  span: Span;
  from: Day;
  to: Day;
  split: Split;
  /** What counts in production and income. */
  sources: { procedures: boolean; adjustments: boolean; writeOffs: boolean; patients: boolean; insurance: boolean };
  broken: Broken;
  adjType: number;
  code: BrokenCode;
  /** As it was read, for what isn't known here. */
  stored: { graph: object; filter: object };
}

export interface Kind {
  type: CellType;
  name: string;
  /** What its values are called. The first one counts to begin with. */
  values: Partial<Record<Values, string>>;
  first: Values;
}
/** In the order of the old list. */
export const kinds: readonly Kind[] = [
  {
    type: "ProductionGraph",
    name: "Production",
    values: { money: "Production $", count: "Count Procedures" },
    first: "money",
  },
  { type: "IncomeGraph", name: "Income", values: { money: "Income $" }, first: "money" },
  { type: "AccountsReceivableGraph", name: "Accounts Receivable", values: { money: "Receivable $" }, first: "money" },
  { type: "NewPatientsGraph", name: "New Patients", values: { count: "Count Patients" }, first: "count" },
  { type: "BrokenApptGraph", name: "Broken Appointments", values: { money: "Fees", count: "Count" }, first: "count" },
];
export const kindOf = (type: CellType): Kind | undefined => kinds.find((one) => one.type === type);

/** As a new one of its kind begins. */
export function newGraph(type: CellType, more: Partial<Graph> = {}): Graph {
  const kind = kindOf(type);
  return {
    type,
    title: kind?.name ?? "",
    subtitle: "",
    values: kind?.first ?? "count",
    form: "line",
    by: "months",
    legend: "none",
    breakdown: "none",
    top: 10,
    span: "Last 12 Months",
    from: "",
    to: "",
    split: "provider",
    sources: { procedures: true, adjustments: true, writeOffs: true, patients: true, insurance: true },
    broken: "appointments",
    adjType: 0,
    code: "missed",
    stored: { graph: {}, filter: {} },
    ...more,
  };
}

/** What the values can be: appointments have no fee. */
export function valuesOf({ type, broken }: Pick<Graph, "type" | "broken">): Kind["values"] {
  const values = kindOf(type)?.values ?? {};
  return type === "BrokenApptGraph" && broken === "appointments" ? { count: "Count" } : values;
}
/** What it shows when what was chosen doesn't go with the rest any more. */
export function fitting(graph: Graph): Graph {
  const values = valuesOf(graph);
  const [first] = Object.keys(values) as Values[];
  return {
    ...graph,
    ...(!values[graph.values] && first && { values: first }),
    // What is owed is one sum at the end of each month.
    ...(graph.type === "AccountsReceivableGraph" && {
      breakdown: "none" as const,
      ...(graph.by !== "years" && { by: "months" as const }),
    }),
  };
}

type Json = Readonly<Record<string, unknown>>;
function objectIn(text: unknown): Json {
  if (typeof text !== "string" || !text) return {};
  try {
    const read: unknown = JSON.parse(text);
    return typeof read === "object" && read !== null && !Array.isArray(read) ? (read as Json) : {};
  } catch {
    return {};
  }
}
function choice<Name extends keyof Kept>(name: Name, number: unknown): One<Name> | undefined {
  const found = Object.entries(kept[name]).find(([, one]) => one === number);
  return found?.[0] as One<Name> | undefined;
}
const dayIn = (text: unknown): Day => (typeof text === "string" && text >= "1880" ? text.slice(0, 10) : "");

/** From a cell of the dashboard. What can't be read is as in a new one of its kind. */
export function readGraph(type: CellType, settings: string): Graph {
  const whole = objectIn(settings);
  const graph = objectIn(whole.GraphJson);
  const filter = objectIn(whole.FilterJson);
  const usual = newGraph(type);
  const is = (name: string, otherwise: boolean) =>
    typeof filter[name] === "boolean" ? (filter[name] as boolean) : otherwise;
  const text = (name: string) => (typeof graph[name] === "string" ? (graph[name] as string) : "");
  const top = Number(graph.BreakdownVal);
  return fitting({
    type,
    title: text("Title") || usual.title,
    subtitle: text("SubTitle"),
    values: choice("values", graph.QtyType) ?? usual.values,
    form: choice("form", graph.SeriesType) ?? usual.form,
    by: choice("by", graph.GroupByType) ?? usual.by,
    legend: choice("legend", graph.LegendDock) ?? usual.legend,
    breakdown: choice("breakdown", graph.BreakdownPref) ?? usual.breakdown,
    top: Number.isInteger(top) ? Math.min(Math.max(top, 1), 100) : usual.top,
    span: choice("span", graph.QuickRangePref) ?? usual.span,
    from: dayIn(graph.DateFrom),
    to: dayIn(graph.DateTo),
    split: choice("split", filter.CurGrouping) ?? usual.split,
    sources: {
      procedures: is("IncludeCompleteProcs", usual.sources.procedures),
      adjustments: is("IncludeAdjustements", usual.sources.adjustments),
      writeOffs: is("IncludeWriteoffs", usual.sources.writeOffs),
      patients: is("IncludePaySplits", usual.sources.patients),
      insurance: is("IncludeInsuranceClaims", usual.sources.insurance),
    },
    broken: choice("broken", filter.CurRunFor) ?? usual.broken,
    adjType: Number(filter.AdjTypeDefNum) || 0,
    code: choice("code", filter.BrokenApptProcCode) ?? usual.code,
    stored: { graph, filter },
  });
}

/** For a cell of the dashboard, so that the Windows app reads it. */
export function writeGraph(graph: Graph, today: Day): string {
  const { from, to } = spanOf(graph, today);
  const { sources } = graph;
  const isOf = (type: CellType) => graph.type === type;
  const GraphJson = {
    ...graph.stored.graph,
    Title: graph.title,
    SubTitle: graph.subtitle,
    QtyType: kept.values[graph.values],
    SeriesType: kept.form[graph.form],
    GroupByType: kept.by[graph.by],
    LegendDock: kept.legend[graph.legend],
    BreakdownPref: kept.breakdown[graph.breakdown],
    BreakdownVal: graph.top,
    QuickRangePref: kept.span[graph.span],
    DateFrom: `${from}T00:00:00`,
    DateTo: `${to}T00:00:00`,
  };
  const FilterJson = {
    ...graph.stored.filter,
    // The names are spelled as they are in what practices have stored.
    IncludeCompleteProcs: isOf("ProductionGraph") && sources.procedures,
    IncludeAdjustements: isOf("ProductionGraph") && sources.adjustments,
    IncludeWriteoffs: isOf("ProductionGraph") && sources.writeOffs,
    IncludePaySplits: isOf("IncomeGraph") && sources.patients,
    IncludeInsuranceClaims: isOf("IncomeGraph") && sources.insurance,
    CurGrouping: kept.split[graph.split],
    CurRunFor: kept.broken[graph.broken],
    AdjTypeDefNum: graph.adjType,
    BrokenApptProcCode: kept.code[graph.code],
  };
  return JSON.stringify({ GraphJson: JSON.stringify(GraphJson), FilterJson: JSON.stringify(FilterJson) });
}

/** Before the first day and after the last one of any practice. */
const always: Range = { from: "1880-01-01", to: "2199-12-31" };
export const isAlways = ({ span }: Pick<Graph, "span">): boolean => span === "All Time";

const first = (day: Day): Day => `${day.slice(0, 7)}-01`;
/** The days of a graph, as they are today. */
export function spanOf({ span, from, to }: Pick<Graph, "span" | "from" | "to">, today: Day): Range {
  const sunday = addDays(today, -weekday(today));
  const month = first(today);
  const year = `${today.slice(0, 4)}-01-01`;
  const months = (start: Day, count: number): Range => ({ from: start, to: addDays(addMonths(start, count), -1) });
  switch (span) {
    case "All Time":
      return always;
    case "Custom":
      return from && to ? { from, to } : { from: today, to: today };
    case "This Week":
      return { from: sunday, to: addDays(sunday, 6) };
    case "Week To Date":
      return { from: sunday, to: today };
    case "This Month":
      return months(month, 1);
    case "Month To Date":
      return { from: month, to: today };
    case "This Year":
      return months(year, 12);
    case "Year To Date":
      return { from: year, to: today };
    case "Previous Week":
      return { from: addDays(sunday, -7), to: addDays(sunday, -1) };
    case "Previous Month":
      return months(addMonths(month, -1), 1);
    case "Previous Year":
      return months(addMonths(year, -12), 12);
    case "Last 7 Days":
      return { from: addDays(today, -7), to: today };
    case "Last 30 Days":
      return { from: addDays(today, -30), to: today };
    case "Last 365 Days":
      return { from: addDays(today, -365), to: today };
    case "Last 12 Months":
      return months(addMonths(month, -12), 12);
  }
}
