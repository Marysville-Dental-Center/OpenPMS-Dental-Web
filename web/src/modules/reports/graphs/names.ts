// SPDX-License-Identifier: AGPL-3.0-or-later
// The names and colors of the series: a provider has the color that the practice gave them, as in the schedule (DashboardCacheProvider).
import type { Lists } from "../../../app/lists";
import { fromArgb } from "../../../ui/colors";
import type { Names } from "./GraphCard";

/** White, and the gray of a provider for whom nobody chose a color. */
const nothing = new Set(["#ffffff", "#f0f0f0"]);
const slots = 8;
/** The same one always has the same color, however many others show. After eight they begin again, paler. */
function slot(at: number): string {
  if (at < 0) return "var(--series-others)";
  const color = `var(--series-${(at % slots) + 1})`;
  return at < slots ? color : `color-mix(in srgb, ${color} 55%, var(--surface-raised))`;
}

export function seriesNames({ Providers, Clinics, Defs }: Lists<"Providers" | "Clinics" | "Defs">): Names {
  const order = <Row extends { ItemOrder: number }>(rows: readonly Row[], number: (row: Row) => number) =>
    rows.toSorted((one, other) => one.ItemOrder - other.ItemOrder).map(number);
  const providers = order(Providers, ({ ProvNum }) => ProvNum);
  const clinics = order(Clinics, ({ ClinicNum }) => ClinicNum);
  const own = new Map(
    Providers.map(({ ProvNum, ProvColor }) => [ProvNum, fromArgb(ProvColor ?? 0)?.toLowerCase()] as const),
  );
  return {
    provider: (number) => Providers.find(({ ProvNum }) => ProvNum === number)?.Abbr || String(number),
    clinic: (number) => Clinics.find(({ ClinicNum }) => ClinicNum === number)?.Description || String(number),
    adjType: (number) => Defs.find(({ DefNum }) => DefNum === number)?.ItemName ?? "",
    colorOf:
      ({ split, breakdown }) =>
      ({ number }) => {
        if (number === null) return breakdown === "none" ? "var(--series-1)" : "var(--series-others)";
        if (split === "clinic") return slot(clinics.indexOf(number));
        const color = own.get(number);
        return color && !nothing.has(color) ? color : slot(providers.indexOf(number));
      },
  };
}
