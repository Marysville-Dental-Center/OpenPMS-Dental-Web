// SPDX-License-Identifier: AGPL-3.0-or-later
// A report as a file, as app writes all lists.
import type { Sheet as AnySheet } from "../../app/exports";
import type { Line } from "./table";

export { asCsv, asText, keep } from "../../app/exports";
export type Sheet = AnySheet<Line>;
