// SPDX-License-Identifier: AGPL-3.0-or-later
// The practice's own lists, as far as the ortho chart needs them: its tabs and fields, the kinds of hardware, the prescriptions, names and settings.
import { useMemo } from "react";
import { defsOf, type ListName, prefOf, type Lists as Raw, useLists as useRows } from "../../app/lists";
import type { Numbering } from "../../ui/tooth-chart";

const names = [
  "Defs",
  "DisplayFields",
  "FieldDefLinks",
  "OrthoChartTabLinks",
  "OrthoChartTabs",
  "OrthoHardwareSpecs",
  "OrthoRxs",
  "PatFieldDefs",
  "PatFieldPickItems",
  "Prefs",
  "Providers",
  "Userods",
] as const satisfies readonly ListName[];
export type Given = Raw<(typeof names)[number]>;

const byNumber = <T>(rows: readonly T[], number: (row: T) => number) => new Map(rows.map((row) => [number(row), row]));
const inOrder = <T extends { ItemOrder: number }>(rows: readonly T[]) =>
  rows.toSorted((one, other) => one.ItemOrder - other.ItemOrder);

export function readLists(rows: Given) {
  const users = byNumber(rows.Userods, (one) => one.UserNum);
  const providers = byNumber(rows.Providers, (one) => one.ProvNum);
  const kinds = byNumber(rows.OrthoHardwareSpecs, (one) => one.OrthoHardwareSpecNum);
  const fields = byNumber(
    rows.DisplayFields.filter((one) => one.Category === "OrthoChart"),
    (one) => one.DisplayFieldNum,
  );
  const numbering =
    (["universal", "fdi", "haderup", "palmer"] as const)[Number(prefOf(rows.Prefs, "UseInternationalToothNumbers"))] ??
    "universal";
  return {
    tabs: inOrder(rows.OrthoChartTabs).filter((one) => !one.IsHidden),
    fieldsOf: (OrthoChartTabNum: number) =>
      inOrder(rows.OrthoChartTabLinks)
        .filter((one) => one.OrthoChartTabNum === OrthoChartTabNum)
        // A link may lead to a field that is gone.
        .flatMap(({ DisplayFieldNum, ColumnWidthOverride }) => {
          const field = fields.get(DisplayFieldNum ?? 0);
          return field ? [{ ...field, ColumnWidth: ColumnWidthOverride || field.ColumnWidth }] : [];
        }),
    fields: [...fields.values()],
    kinds: inOrder(rows.OrthoHardwareSpecs).filter((one) => !one.IsHidden),
    kind: (number: number | null | undefined) => (number ? kinds.get(number) : undefined),
    prescriptions: inOrder(rows.OrthoRxs),
    user: (number: number | null | undefined) => (number ? users.get(number) : undefined),
    provider: (number: number | null | undefined) => (number ? providers.get(number) : undefined),
    providers: inOrder(rows.Providers).filter((one) => !one.IsHidden),
    /** Those of the practice's own fields that show here. A link says where one is not to show. */
    patFields: inOrder(rows.PatFieldDefs).filter(
      ({ IsHidden, PatFieldDefNum }) =>
        !IsHidden &&
        !rows.FieldDefLinks.some(
          (link) =>
            link.FieldDefType === "Patient" &&
            link.FieldLocation === "OrthoChart" &&
            link.FieldDefNum === PatFieldDefNum,
        ),
    ),
    patFieldItems: rows.PatFieldPickItems,
    chartColors: defsOf(rows.Defs, "ChartGraphicColors", { withHidden: true }),
    /** With American numbers, hardware is written the way of Palmer: UR6. */
    numbering: (numbering === "universal" ? "palmer" : numbering) as Numbering,
    isOn: (name: string): boolean => ["1", "true"].includes(prefOf(rows.Prefs, name).toLowerCase()),
  };
}
export type Lists = ReturnType<typeof readLists>;

export function useOrthoLists() {
  const { lists, error, refetch } = useRows(...names);
  return { lists: useMemo(() => (lists ? readLists(lists) : null), [lists]), error, refetch };
}
