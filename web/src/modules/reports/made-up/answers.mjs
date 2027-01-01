// SPDX-License-Identifier: AGPL-3.0-or-later
// Reports for the made-up web server (dev/world.mjs).
import { routes } from "../../../../dev/world.mjs";
import { displayReports } from "./reports.mjs";
import { definitionList, payTypes, run } from "./runs.mjs";

export const rights = ["Reports"];
export const lists = { DisplayReports: displayReports, Defs: payTypes };
export const looks = [
  "/reports",
  "/reports?view=favorites&from=2026-12-01&to=2026-12-31",
  "/reports/payments?from=2026-12-01&to=2026-12-31",
  "/reports/production-and-income?View=Annual&from=2026-01-01&to=2026-12-31",
  "/reports/aging",
  "/reports/referred-procedure-tracking",
];

export function begin({ today }) {
  return routes({
    "GET /reports": () => definitionList(),
    ...Object.fromEntries(
      definitionList().Items.map(({ Report }) => [
        `POST /reports/${Report}/Run`,
        ({ given }) => run(Report, given, today),
      ]),
    ),
    "POST /audit/trail/Printing": () => undefined,
  });
}
