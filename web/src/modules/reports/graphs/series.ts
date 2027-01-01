// SPDX-License-Identifier: AGPL-3.0-or-later
// From the rows of the reports to the lines and columns of a graph (GraphQuantityOverTime.FilterData of the Windows app).
import type { Schemas } from "../../../api/types";
import { addDays, addMonths, type Day, weekday } from "../../../ui/dates";
import type { Range } from "../period";
import { type By, type Graph, isAlways, spanOf } from "./settings";

export type ReportName =
  | "Graph.AccountsReceivable"
  | "Graph.Adjustments"
  | "Graph.BrokenAdjustments"
  | "Graph.BrokenAppointments"
  | "Graph.BrokenProcs"
  | "Graph.CompletedProcs"
  | "Graph.InsurancePayments"
  | "Graph.NewPatients"
  | "Graph.PatientPayments"
  | "Graph.WriteOffs";

/** Which reports a graph is made of. */
export function reportsOf({ type, sources, broken }: Graph): readonly ReportName[] {
  const some = (names: readonly (ReportName | false)[]) => names.filter((one): one is ReportName => one !== false);
  switch (type) {
    case "ProductionGraph":
      // The write-offs of capitation count with the procedures.
      return some([
        sources.procedures && "Graph.CompletedProcs",
        (sources.procedures || sources.writeOffs) && "Graph.WriteOffs",
        sources.adjustments && "Graph.Adjustments",
      ]);
    case "IncomeGraph":
      return some([sources.patients && "Graph.PatientPayments", sources.insurance && "Graph.InsurancePayments"]);
    case "AccountsReceivableGraph":
      return ["Graph.AccountsReceivable"];
    case "NewPatientsGraph":
      return ["Graph.NewPatients"];
    case "BrokenApptGraph":
      return [
        broken === "adjustments"
          ? "Graph.BrokenAdjustments"
          : broken === "procedures"
            ? "Graph.BrokenProcs"
            : "Graph.BrokenAppointments",
      ];
    default:
      return [];
  }
}

/** One question for each report, over the days of all graphs that need it. */
export function questionsOf(graphs: readonly Graph[], today: Day): ReadonlyMap<ReportName, Range> {
  const all = new Map<ReportName, Range>();
  for (const graph of graphs) {
    const span = whole(spanOf(graph, today), graph.by);
    for (const report of reportsOf(graph)) {
      const now = all.get(report);
      all.set(report, {
        from: now && now.from < span.from ? now.from : span.from,
        to: now && now.to > span.to ? now.to : span.to,
      });
    }
  }
  return all;
}

const start = (day: Day, by: By): Day => {
  switch (by) {
    case "years":
      return `${day.slice(0, 4)}-01-01`;
    case "months":
      return `${day.slice(0, 7)}-01`;
    case "weeks":
      return addDays(day, -weekday(day));
    case "days":
      return day;
  }
};
const next = (day: Day, by: By): Day =>
  by === "years" ? addMonths(day, 12) : by === "months" ? addMonths(day, 1) : addDays(day, by === "weeks" ? 7 : 1);
/** To the whole weeks, months or years that it touches. */
const whole = ({ from, to }: Range, by: By): Range => ({
  from: start(from, by),
  to: addDays(next(start(to, by), by), -1),
});

type Table = Schemas["ReportTable"];
interface Point {
  day: Day;
  value: number;
  provider: number;
  clinic: number;
}

const codes = { missed: ["D9986"], canceled: ["D9987"], both: ["D9986", "D9987"] } as const;

/** What of a report's rows counts in this graph. */
export function pointsOf(graph: Graph, report: ReportName, { Columns, Rows }: Table): readonly Point[] {
  const at = new Map(Columns.map(({ Key }, index) => [Key, index]));
  const cell = (row: readonly unknown[], key: string) => row[at.get(key) ?? -1];
  const value = graph.type === "AccountsReceivableGraph" ? "Balance" : graph.values === "count" ? "Count" : "Amount";
  const counts = (row: readonly unknown[]): boolean => {
    if (report === "Graph.WriteOffs")
      return cell(row, "IsCapitation") === true ? graph.sources.procedures : graph.sources.writeOffs;
    if (report === "Graph.BrokenAdjustments") return cell(row, "AdjType") === graph.adjType;
    if (report === "Graph.BrokenProcs")
      return (codes[graph.code] as readonly unknown[]).includes(cell(row, "ProcCode"));
    return true;
  };
  return Rows.filter(counts).map((row) => ({
    day: String(cell(row, "Date")),
    // Write-offs and adjustments have no number of procedures.
    value: Number(cell(row, value) ?? 0),
    provider: Number(cell(row, "ProvNum") ?? 0),
    clinic: Number(cell(row, "ClinicNum") ?? 0),
  }));
}

export interface Series {
  /** The provider or the clinic; nothing for all together and for all others. */
  number: number | null;
  name: string;
  values: readonly number[];
  sum: number;
}
export interface Drawn {
  /** The first day of each part. */
  parts: readonly Day[];
  by: By;
  series: readonly Series[];
  /** That could be shown, but were switched off. */
  hidden: readonly Series[];
}

/** For a graph over many years by the day: more than a screen has points. */
const mostParts = 4_000;
const cents = (sum: number): number => Math.round(sum * 100) / 100;

/**
 * `names`: of providers and clinics. `off`: the numbers that somebody has switched off in the legend; "others" are those that stand
 * together.
 */
export function drawn(
  graph: Graph,
  points: readonly Point[],
  today: Day,
  names: { provider: (number: number) => string; clinic: (number: number) => string },
  off: ReadonlySet<number | "others"> = new Set(),
): Drawn {
  const { by, split, breakdown, top, type } = graph;
  let span = spanOf(graph, today);
  if (isAlways(graph)) {
    const days = points.map(({ day }) => day).toSorted();
    const [first = today] = days;
    span = { from: first, to: days.at(-1) ?? today };
  }
  const parts: Day[] = [];
  for (let day = start(span.from, by); day <= span.to && parts.length < mostParts; day = next(day, by)) parts.push(day);
  const place = new Map(parts.map((day, at) => [day, at]));

  // Nothing tells the series of accounts receivable apart.
  const isOwed = type === "AccountsReceivableGraph";
  const numberOf = (point: Point) => (isOwed ? 0 : split === "clinic" ? point.clinic : point.provider);
  const all = new Map<number, number[]>();
  const last = new Map<number, Day>();
  for (const point of points) {
    const at = place.get(start(point.day, by));
    if (at === undefined) continue;
    const number = numberOf(point);
    const values = all.get(number) ?? parts.map(() => 0);
    all.set(number, values);
    // What is owed isn't added up: at the end of a year it is what was owed in its last month.
    if (!isOwed) values[at] = (values[at] ?? 0) + point.value;
    else if (point.day >= (last.get(at) ?? "")) {
      values[at] = point.value;
      last.set(at, point.day);
    }
  }
  const nameOf = (number: number) =>
    split === "clinic"
      ? number <= 0
        ? "Unassigned"
        : names.clinic(number)
      : number === 0
        ? "None"
        : names.provider(number);
  const ordered = [...all]
    .map(([number, values]): Series => {
      const rounded = values.map(cents);
      return { number, name: nameOf(number), values: rounded, sum: cents(rounded.reduce((sum, one) => sum + one, 0)) };
    })
    .toSorted((one, other) => other.sum - one.sum || (one.name < other.name ? -1 : 1));
  const hidden = ordered.filter(({ number }) => number !== null && off.has(number));
  const shown = ordered.filter((one) => !hidden.includes(one));

  // So many stand by themselves. One that is switched off still takes its place, so that no other comes in for it.
  const places =
    breakdown === "all"
      ? shown.length
      : breakdown === "none"
        ? 0
        : (breakdown === "percent" ? Math.ceil((ordered.length * top) / 100) : top) - hidden.length;
  const alone = shown.slice(0, Math.max(places, 0));
  const rest = shown.slice(alone.length);
  const together: Series = {
    number: null,
    name: breakdown === "none" ? "All" : "All Other",
    values: parts.map((_, at) => cents(rest.reduce((sum, { values }) => sum + (values[at] ?? 0), 0))),
    sum: cents(rest.reduce((sum, one) => sum + one.sum, 0)),
  };
  const isOff = off.has("others") && breakdown !== "none";
  return {
    parts,
    by,
    series: [...alone, ...(rest.length > 0 && !isOff ? [together] : [])],
    hidden: [...hidden, ...(rest.length > 0 && isOff ? [together] : [])],
  };
}
