// SPDX-License-Identifier: AGPL-3.0-or-later
// Tables, tooth charts and the charts of a screening: what the program gives them, and what one can set.
import { expect, test } from "vitest";
import {
  chartWithin,
  heightOfChart,
  isPrimary,
  newCharts,
  newSpecials,
  newTables,
  tableOf,
  whyNoChart,
  withTeeth,
} from "./byProgram";
import type { Draft, FieldDef } from "./draft";
import { newField, type SheetKind } from "./offered";
import { isSizable } from "./places";

const def: Draft["def"] = { SheetType: "Screening", FontName: "Arial", FontSize: 9, Width: 850, Height: 1100 };
const usual = "0;d,m,ling;d,m,ling;";
const kind = {
  Grids: [
    {
      FieldName: "StatementMain",
      Width: 300,
      Height: 30,
      Columns: [
        { Name: "date", Heading: "Date", Width: 75 },
        { Name: "amount", Heading: "", Width: 225 },
      ],
      CanChangeGrowth: false,
    },
  ],
  Specials: [{ FieldName: "toothChart", Width: 500, Height: 370, IsSizeFixed: false, KeepsShape: true }],
  ScreenCharts: [{ FieldName: "ChartSealantComplete", Width: 731, Height: 128, FieldValue: usual }],
} as unknown as SheetKind;
const made = (
  one: { type: NonNullable<FieldDef["FieldType"]>; FieldName?: string; more?: Partial<FieldDef> } | undefined,
) => newField(def, one?.type ?? "Line", one?.FieldName, one?.more);

test("new ones have the size and the growth that the program gives them", () => {
  expect(made(newTables(kind)[0])).toMatchObject({
    FieldType: "Grid",
    FieldName: "StatementMain",
    Width: 300,
    Height: 30,
    GrowthBehavior: "DownGlobal",
  });
  expect(made(newSpecials(kind)[0])).toMatchObject({ FieldName: "toothChart", Width: 500, Height: 370 });
  expect(made(newCharts(kind)[0])).toMatchObject({ FieldName: "ChartSealantComplete", FieldValue: usual, Width: 731 });
  expect(newCharts(kind)[0]?.text).toBe("Screening chart: done");
});

test("which of them one can size: not the tables, nor the legend", () => {
  const sized = (FieldType: NonNullable<FieldDef["FieldType"]>, FieldName: string) =>
    isSizable({ FieldType, FieldName });
  expect(sized("Special", "toothChart")).toBe(true);
  expect(sized("Special", "toothChartLegend")).toBe(false);
  expect(sized("Grid", "StatementMain")).toBe(false);
  expect(sized("ScreenChart", "ChartSealantComplete")).toBe(false);
  expect(tableOf(kind, { FieldType: "Grid", FieldName: "StatementMain" })?.Columns).toHaveLength(2);
  expect(tableOf(null, { FieldType: "Grid", FieldName: "StatementMain" })).toBeUndefined();
});

test("a tooth chart keeps its shape in the middle of its frame", () => {
  expect(heightOfChart(820)).toBe(614);
  expect(chartWithin({ XPos: 100, YPos: 50, Width: 1000, Height: 307 })).toEqual({
    x: 395,
    y: 50,
    width: 410,
    height: 307,
  });
});

test("permanent and primary teeth: what the program begins each with", () => {
  const chart: FieldDef = { FieldType: "ScreenChart", FieldName: "ChartSealantComplete", FieldValue: usual };
  const primary = withTeeth(kind, chart, true);
  expect(primary).toBe(`1;${",,;".repeat(21)}`);
  expect(isPrimary({ ...chart, FieldValue: primary })).toBe(true);
  expect(withTeeth(kind, { ...chart, FieldValue: primary }, false)).toBe(usual);
  // Nothing is lost when it is so already; an old one without a sign has permanent teeth.
  expect(withTeeth(kind, { ...chart, FieldValue: "0;b,,;" }, false)).toBe("0;b,,;");
  expect(isPrimary({ ...chart, FieldValue: "d,m,ling;" })).toBe(false);
});

test("each chart of a screening stands once in a language", () => {
  const items = [
    { key: "a", field: { FieldType: "ScreenChart" as const, FieldName: "ChartSealantComplete", Language: "" } },
  ];
  expect(whyNoChart({ def, items }, "", "ChartSealantComplete")).toMatch(/already/);
  expect(whyNoChart({ def, items }, "spa", "ChartSealantComplete")).toBeUndefined();
  expect(whyNoChart({ def, items }, "", "ChartSealantTreatment")).toBeUndefined();
});
