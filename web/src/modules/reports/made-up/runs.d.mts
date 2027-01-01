// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Schemas } from "../../../api/types";

export const payTypes: readonly { DefNum: number; Category: string; ItemName: string }[];
export function definitionList(): Schemas["ReportDefinitionList"];
/** Nothing for a report that isn't made up. */
export function run(report: string, body: Schemas["ReportRunRequest"], today: string): Schemas["ReportRun"] | undefined;
