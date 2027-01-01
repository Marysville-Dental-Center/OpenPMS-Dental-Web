// SPDX-License-Identifier: AGPL-3.0-or-later
// Report Setup (ReportSetupLayout.cs, ReportPermissionEdit.cs): the order of the reports, and which of them a group may run.
import type { Schemas } from "../../../api/types";
import type { ListRows } from "../../../app/lists";

export type Report = ListRows["DisplayReports"];
const categories: readonly [Schemas["DisplayReportCategory"], string][] = [
  ["ProdInc", "Production & Income"],
  ["Daily", "Daily"],
  ["Monthly", "Monthly"],
  ["Lists", "Lists"],
  ["PublicHealth", "Public Health"],
  ["ArizonaPrimaryCare", "Arizona Primary Care"],
];
export const categoryText = ({ Category }: Report): string =>
  categories.find(([one]) => one === Category)?.[1] ?? Category;

export function inCategories(all: readonly Report[], hasArizona: boolean): readonly Report[] {
  const placeOf = ({ Category }: Report) => categories.findIndex(([one]) => one === Category);
  return all
    .filter(({ Category }) => hasArizona || Category !== "ArizonaPrimaryCare")
    .toSorted(
      (one, other) =>
        placeOf(one) - placeOf(other) ||
        one.ItemOrder - other.ItemOrder ||
        one.DisplayReportNum - other.DisplayReportNum,
    );
}

/** The program's own name: "ODIncompleteProcNotes" as "Incomplete Proc Notes". */
export const ownName = (internal: string): string =>
  internal
    .replace(/^OD(?=[A-Z])/, "")
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/([A-Z]+)([A-Z][a-z])/g, "$1 $2");

/** Only those whose place changed. A report stays in its category, so a drag into another one changes nothing. */
export function placesChanged(
  shown: readonly Report[],
  keys: readonly number[],
): readonly { DisplayReportNum: number; ItemOrder: number }[] {
  const byKey = new Map(shown.map((one) => [one.DisplayReportNum, one]));
  const next = keys.flatMap((key) => byKey.get(key) ?? []);
  return [...new Set(shown.map(({ Category }) => Category))].flatMap((category) =>
    next
      .filter(({ Category }) => Category === category)
      .flatMap(({ DisplayReportNum, ItemOrder }, at) =>
        ItemOrder === at ? [] : [{ DisplayReportNum, ItemOrder: at }],
      ),
  );
}

/** What a group may run: all, those that come later too, or single ones. */
export interface Allowed {
  isAll: boolean;
  keys: readonly number[];
}
export const allowedOf = (grants: readonly { FKey?: number | null }[]): Allowed => {
  const keys = grants.map(({ FKey }) => FKey ?? 0);
  return { isAll: keys.includes(0), keys: keys.filter((one) => one !== 0) };
};
export const isAllowed = ({ isAll, keys }: Allowed, report: number): boolean => isAll || keys.includes(report);

/** One taken from all leaves the others; the last missing one makes it all. */
export function toggled(now: Allowed, report: number, all: readonly number[]): Allowed {
  if (isAllowed(now, report))
    return { isAll: false, keys: (now.isAll ? all : now.keys).filter((one) => one !== report) };
  const keys = [...now.keys, report];
  return all.every((one) => keys.includes(one)) ? { isAll: true, keys: [] } : { isAll: false, keys };
}
