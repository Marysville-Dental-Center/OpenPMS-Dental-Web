// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Schemas } from "../../../api/types";

export function supplyUsage(groupBy?: string): Schemas["SupplyUsageReport"];
export function slips(aptNums: readonly number[]): Schemas["SheetsFilled"];
export const labelPeople: Schemas["PatientsForLabels"]["Items"];
