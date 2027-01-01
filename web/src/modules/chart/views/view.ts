// SPDX-License-Identifier: AGPL-3.0-or-later
// A chart view while somebody changes it: its name, boxes and dates, and its columns with their names, widths and order (FormChartView in the
// Windows app).
import type { Schemas } from "../../../api/types";
import { type Boxes, boxesOf, everything } from "../filters";
import type { ChartView } from "../lists";

export interface ViewColumn {
  DisplayFieldNum: number | null;
  InternalName: string;
  Description: string;
  ColumnWidth: number;
}
export interface ViewDraft {
  /** Null: a new one. */
  ChartViewNum: number | null;
  name: string;
  boxes: Boxes;
  dates: ChartView["DatesShowing"];
  isTpCharting: boolean;
  /** None: the usual ones. */
  columns: readonly ViewColumn[];
}

export const newView = (boxes: Boxes = everything()): ViewDraft => ({
  ChartViewNum: null,
  name: "",
  boxes,
  dates: "All",
  isTpCharting: false,
  columns: [],
});

export function viewDraft(whole: Schemas["ChartViewWhole"]): ViewDraft {
  return {
    ChartViewNum: whole.ChartViewNum ?? null,
    name: whole.Description ?? "",
    boxes: boxesOf(whole as ChartView),
    dates: whole.DatesShowing ?? "All",
    isTpCharting: whole.IsTpCharting ?? false,
    columns: (whole.DisplayFields ?? [])
      .toSorted((one, other) => (one.ItemOrder ?? 0) - (other.ItemOrder ?? 0))
      .map((one) => ({
        DisplayFieldNum: one.DisplayFieldNum ?? null,
        InternalName: one.InternalName ?? "",
        Description: one.Description ?? "",
        ColumnWidth: one.ColumnWidth ?? 0,
      })),
  };
}

export const faultOfView = ({ name, columns }: ViewDraft): string | null =>
  !name.trim()
    ? "View description cannot be blank."
    : columns.some(({ ColumnWidth }) => !Number.isInteger(ColumnWidth) || ColumnWidth < 0)
      ? "A width is a whole number."
      : null;

const objects = [
  ["appointments", "Appointments"],
  ["commlog", "CommLog"],
  ["family", "CommLogFamily"],
  ["superFamily", "CommLogSuperFamily"],
  ["tasks", "Tasks"],
  ["email", "Email"],
  ["labCases", "LabCases"],
  ["rx", "Rx"],
  ["sheets", "Sheets"],
] as const;
const statuses = [
  ["planned", "TP"],
  ["completed", "C"],
  ["existing", "EC"],
  ["referred", "R"],
  ["conditions", "Cn"],
] as const;

export const bodyOfView = ({
  ChartViewNum,
  name,
  boxes,
  dates,
  isTpCharting,
  columns,
}: ViewDraft): Schemas["ChartViewSave"] => ({
  ...(ChartViewNum && { ChartViewNum }),
  Description: name.trim(),
  ObjectTypes: objects.filter(([box]) => boxes[box]).map(([, object]) => object),
  ProcStatuses: statuses.filter(([box]) => boxes[box]).map(([, status]) => status),
  ShowProcNotes: boxes.notes,
  IsAudit: boxes.audit,
  SelectedTeethOnly: boxes.selectedTeeth,
  DatesShowing: dates,
  IsTpCharting: isTpCharting,
  DisplayFields: columns.map(({ DisplayFieldNum, ...one }) => ({
    ...(DisplayFieldNum && { DisplayFieldNum }),
    ...one,
  })),
});

/** One step up or down; at the end it stays. */
export function moved<T>(all: readonly T[], at: number, by: -1 | 1): readonly T[] {
  const to = at + by;
  const [one, other] = [all[at], all[to]];
  if (one === undefined || other === undefined) return all;
  return all.map((each, place) => (place === at ? other : place === to ? one : each));
}
