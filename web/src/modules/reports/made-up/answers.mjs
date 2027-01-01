// SPDX-License-Identifier: AGPL-3.0-or-later
// Reports for the made-up web server (dev/world.mjs).
import { displayReports } from "./reports.mjs";

export const rights = ["Reports"];
export const lists = { DisplayReports: displayReports };
export const looks = ["/reports", "/reports?view=favorites&from=2026-12-01&to=2026-12-31"];
