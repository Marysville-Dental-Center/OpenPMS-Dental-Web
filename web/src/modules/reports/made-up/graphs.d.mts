// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Schemas } from "../../../api/types";

export const graphReports: readonly string[];
export function runGraph(
  Report: string,
  body: { DateFrom?: string; DateTo?: string },
  today: string,
  people?: number,
): Schemas["ReportRun"];
type Cell = Schemas["DashboardGroupUpdate"]["Items"][number]["Cells"][number];
export function cell(row: number, column: number, type: string, graph: object, filter?: object): Cell;
export function ownTabs(): Schemas["DashboardGroup"];
