// SPDX-License-Identifier: AGPL-3.0-or-later
// Reports for the made-up web server (dev/world.mjs).
import { routes } from "../../../../dev/world.mjs";
import { claimLists, makeClaims } from "./claims.mjs";
import { displayReports } from "./reports.mjs";
import { definitionList, payTypes, run } from "./runs.mjs";

export const rights = ["Reports", "UpdateCustomTracking", "NewClaimsProcNotBilled"];
export const lists = {
  ...claimLists,
  DisplayReports: displayReports,
  Defs: [...payTypes, ...claimLists.Defs],
  Prefs: [{ PrefName: "ClearinghouseDefaultDent", ValueString: "1" }],
};
export const looks = [
  "/reports",
  "/reports?view=favorites&from=2026-12-01&to=2026-12-31",
  "/reports/payments?from=2026-12-01&to=2026-12-31",
  "/reports/production-and-income?View=Annual&from=2026-01-01&to=2026-12-31",
  "/reports/aging",
  "/reports/outstanding-insurance-claims",
  "/reports/procedures-not-billed-to-insurance",
  "/reports/claims-not-sent",
  "/reports/unfinalized-insurance-payments",
  "/reports/treatment-finder",
  "/reports/payment-plans-overcharged",
  "/reports/referred-procedure-tracking",
];

export function begin({ today }) {
  const claims = makeClaims(today);
  return routes({
    ...claims.routes,
    "GET /reports": () => definitionList(),
    ...Object.fromEntries(
      definitionList().Items.map(({ Report }) => [
        `POST /reports/${Report}/Run`,
        ({ given }) => run(Report, given, today, claims),
      ]),
    ),
    "POST /audit/trail/Printing": () => undefined,
  });
}
