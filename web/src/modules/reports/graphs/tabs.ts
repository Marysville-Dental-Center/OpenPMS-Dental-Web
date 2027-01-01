// SPDX-License-Identifier: AGPL-3.0-or-later
// The tabs of Graphic Reports: how many rows and columns each has, and which graph stands where (DashboardTabCtrl, DashboardPanelCtrl).
import type { Operations, Schemas } from "../../../api/types";
import type { Day } from "../../../ui/dates";
import { type Graph, newGraph, readGraph, type Split, writeGraph } from "./settings";

/** The only dashboard that the program has. */
export const group = "Default";

export interface Placed {
  row: number;
  column: number;
  graph: Graph;
  /** As it was read, until somebody changes the graph: then it goes back as it came. */
  stored?: Cell;
}
export interface Tab {
  name: string;
  rows: number;
  columns: number;
  placed: readonly Placed[];
  owner?: Pick<Item, "UserNum" | "UserGroupNum">;
}

type Body = Operations["setDashboardGroup"]["Body"];
type Item = Body["Items"][number];
type Cell = Item["Cells"][number];

export function readTabs({ Items }: Schemas["DashboardGroup"]): readonly Tab[] {
  return (Items as readonly (Partial<Schemas["DashboardLayout"]> & { Cells?: readonly Cell[] })[])
    .toSorted((one, other) => (one.DashboardTabOrder ?? 0) - (other.DashboardTabOrder ?? 0))
    .map(({ DashboardTabName = "", DashboardRows = 1, DashboardColumns = 1, Cells = [], UserNum, UserGroupNum }) => ({
      name: DashboardTabName,
      rows: Math.max(DashboardRows, 1),
      columns: Math.max(DashboardColumns, 1),
      placed: Cells.map((stored) => ({
        row: stored.CellRow ?? 0,
        column: stored.CellColumn ?? 0,
        graph: readGraph(stored.CellType, stored.CellSettings ?? ""),
        stored,
      })),
      owner: { UserNum: UserNum ?? null, UserGroupNum: UserGroupNum ?? null },
    }));
}

export const writeTabs = (tabs: readonly Tab[], today: Day): Body => ({
  Items: tabs.map(({ name, rows, columns, placed, owner }, order) => ({
    UserNum: owner?.UserNum ?? null,
    UserGroupNum: owner?.UserGroupNum ?? null,
    DashboardTabName: name,
    DashboardTabOrder: order,
    DashboardRows: rows,
    DashboardColumns: columns,
    Cells: placed.map(({ row, column, graph, stored }) => ({
      CellRow: row,
      CellColumn: column,
      CellType: graph.type,
      CellSettings: stored?.CellSettings ?? writeGraph(graph, today),
      LastQueryTime: stored?.LastQueryTime ?? null,
      LastQueryData: stored?.LastQueryData ?? "",
      RefreshRateSeconds: stored?.RefreshRateSeconds ?? 0,
    })),
  })),
});

const inGrid = (graphs: readonly Graph[], columns: number): readonly Placed[] =>
  graphs.map((graph, at) => ({ row: Math.floor(at / columns), column: at % columns, graph }));
const month = (type: Graph["type"], name: string, more: Partial<Graph> = {}) =>
  newGraph(type, { title: `${name} - Last 12 Months`, ...more });
const days = (type: Graph["type"], name: string, more: Partial<Graph> = {}) =>
  newGraph(type, { title: `${name} - Last 30 Days`, span: "Last 30 Days", by: "days", ...more });

const practice: Tab = {
  name: "Practice Defaults",
  rows: 2,
  columns: 3,
  placed: inGrid(
    [
      month("ProductionGraph", "Production"),
      month("IncomeGraph", "Income"),
      month("BrokenApptGraph", "Broken Appointments", { by: "weeks" }),
      month("AccountsReceivableGraph", "Accounts Receivable"),
      month("NewPatientsGraph", "New Patients"),
      days("ProductionGraph", "Production"),
    ],
    3,
  ),
};
function splitBy(split: Split, name: string): Tab {
  const more = { split, form: "stacked", legend: "bottom", breakdown: "top", top: 10 } as const;
  return {
    name,
    rows: 2,
    columns: 3,
    placed: inGrid(
      [
        month("ProductionGraph", "Production", more),
        month("IncomeGraph", "Income", more),
        month("BrokenApptGraph", "Broken Appointments", more),
        days("ProductionGraph", "Production", more),
        days("IncomeGraph", "Income", more),
        month("NewPatientsGraph", "New Patients", more),
      ],
      3,
    ),
  };
}
/** The tabs that a practice has until it makes its own, and can add later. */
export const defaults = (hasClinics: boolean): readonly Tab[] => [
  practice,
  ...(hasClinics ? [splitBy("clinic", "Clinic Defaults")] : []),
  splitBy("provider", "Provider Defaults"),
];

export const graphAt = ({ placed }: Tab, row: number, column: number): Placed | undefined =>
  placed.find((one) => one.row === row && one.column === column);

export const put = (tab: Tab, row: number, column: number, graph: Graph): Tab => ({
  ...tab,
  placed: [...tab.placed.filter((one) => one.row !== row || one.column !== column), { row, column, graph }],
});
export const change = (tab: Tab, { row, column }: Placed, graph: Graph): Tab => put(tab, row, column, graph);
export const without = (tab: Tab, at: Placed): Tab => ({ ...tab, placed: tab.placed.filter((one) => one !== at) });

export type Way = "Left" | "Right" | "Up" | "Down";
/** To the next place. What stands there comes here. */
export function moved(tab: Tab, at: Placed, way: Way): Tab | null {
  const row = at.row + (way === "Down" ? 1 : way === "Up" ? -1 : 0);
  const column = at.column + (way === "Right" ? 1 : way === "Left" ? -1 : 0);
  if (row < 0 || column < 0 || row >= tab.rows || column >= tab.columns) return null;
  const other = graphAt(tab, row, column);
  return {
    ...tab,
    placed: tab.placed.map((one) =>
      one === at ? { ...one, row, column } : one === other ? { ...one, row: at.row, column: at.column } : one,
    ),
  };
}

type Line = "row" | "column";
const countOf = { row: "rows", column: "columns" } as const;
/** A row or a column less, with what stands in it. The last one stays. */
export function withoutLine(tab: Tab, line: Line, at: number): Tab {
  if (tab[countOf[line]] <= 1) return tab;
  return {
    ...tab,
    [countOf[line]]: tab[countOf[line]] - 1,
    placed: tab.placed
      .filter((one) => one[line] !== at)
      .map((one) => (one[line] > at ? { ...one, [line]: one[line] - 1 } : one)),
  };
}

/** "Tab 2": the first name of this kind that is free. */
export function freeName(tabs: readonly Tab[]): string {
  let at = 1;
  while (tabs.some(({ name }) => name === `Tab ${at}`)) at += 1;
  return `Tab ${at}`;
}
