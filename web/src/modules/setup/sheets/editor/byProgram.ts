// SPDX-License-Identifier: AGPL-3.0-or-later
// What the program draws by itself: tables, tooth charts and legends, the inserter's barcode, the charts of a screening (FormSheetFieldGrid, …Special, …Chart).
// A layout says where they stand; their columns, their widths and some of their sizes are the program's, and the server says them (`getSheetKind`).
import { namesOnDashboard } from "./dashboard";
import type { Draft, FieldDef } from "./draft";
import type { New, SheetKind } from "./offered";

type Table = SheetKind["Grids"][number];
type Special = SheetKind["Specials"][number];
export const tableOf = (kind: SheetKind | null, { FieldType, FieldName }: FieldDef): Table | undefined =>
  FieldType === "Grid" ? kind?.Grids.find((one) => one.FieldName === FieldName) : undefined;
export const specialOf = (kind: SheetKind | null, { FieldType, FieldName }: FieldDef): Special | undefined =>
  FieldType === "Special" ? kind?.Specials.find((one) => one.FieldName === FieldName) : undefined;

/** Names as people say them. What isn't among them goes by its own. */
const names: Readonly<Record<string, string>> = {
  ...namesOnDashboard,
  toothChart: "Tooth chart",
  toothChartLegend: "Legend of the tooth chart",
  ChartSealantComplete: "Screening chart: done",
  ChartSealantTreatment: "Screening chart: needed",
};
export const calledByProgram = (FieldName: string): string => names[FieldName] ?? FieldName;

/** As wide as 410 and as high as 307: so a tooth chart is drawn, whatever its frame is. */
const chart = { width: 410, height: 307 };
export const heightOfChart = (Width: number): number => Math.round((Width * chart.height) / chart.width);
/** Where the chart stands within its frame. */
export function chartWithin({ XPos = 0, YPos = 0, Width = 0, Height = 0 }: FieldDef) {
  const by = Math.min(Width / chart.width, Height / chart.height);
  const [width, height] = [chart.width * by, chart.height * by];
  return { x: XPos + (Width - width) / 2, y: YPos + (Height - height) / 2, width, height };
}

const sized = ({ Width, Height }: { Width: number; Height: number }) => ({ Width, Height });
export const newTables = ({ Grids, SheetType }: SheetKind): readonly New[] =>
  Grids.map(
    (one): New => ({
      text: calledByProgram(one.FieldName),
      type: "Grid",
      FieldName: one.FieldName,
      more: {
        ...sized(one),
        FontName: "",
        FontSize: 8.5,
        GrowthBehavior: SheetType === "PatientDashboardWidget" ? "None" : "DownGlobal",
      },
    }),
  );
export const newSpecials = ({ Specials }: SheetKind): readonly New[] =>
  Specials.map(
    (one): New => ({
      text: calledByProgram(one.FieldName),
      type: "Special",
      FieldName: one.FieldName,
      more: { ...sized(one), FontName: "Calibri", GrowthBehavior: "None" },
    }),
  );
export const newCharts = ({ ScreenCharts }: SheetKind): readonly New[] =>
  ScreenCharts.map(
    (one): New => ({
      text: calledByProgram(one.FieldName),
      type: "ScreenChart",
      FieldName: one.FieldName,
      more: { ...sized(one), FieldValue: one.FieldValue },
    }),
  );
/** Each of the two charts once in a language: filling knows them by their names. */
export const whyNoChart = ({ items }: Draft, language: string, FieldName: string | undefined): string | undefined =>
  items.some(
    ({ field }) =>
      field.FieldType === "ScreenChart" && field.FieldName === FieldName && (field.Language ?? "") === language,
  )
    ? "It stands on this layout already."
    : undefined;

// ---- The teeth of a screening's chart ----------------------------------------------------------------------------------------------------

/** "0;" before permanent teeth, "1;" before primary ones. Old layouts have none, and mean permanent ones. */
export const isPrimary = ({ FieldValue = "" }: FieldDef): boolean => FieldValue.startsWith("1");
/** Of primary teeth nothing is filled in beforehand: 21 places, as the program writes them. */
const primary = `1;${",,;".repeat(21)}`;
export function withTeeth(kind: SheetKind | null, field: FieldDef, isPrimaryNow: boolean): string {
  const now = field.FieldValue ?? "";
  if (isPrimary(field) === isPrimaryNow) return now;
  if (isPrimaryNow) return primary;
  const usual = kind?.ScreenCharts.find(({ FieldName }) => FieldName === field.FieldName)?.FieldValue;
  return usual ?? `0;${now.slice(2)}`;
}
