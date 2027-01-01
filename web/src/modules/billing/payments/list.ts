// SPDX-License-Identifier: AGPL-3.0-or-later
// The insurance payments of some days, one for each check or transfer.
import type { Operations, Schemas } from "../../../api/types";
import { addDays, type Day } from "../../../ui/dates";
import { type Cents, toCents } from "../../../ui/money";

export type PaymentRow = Schemas["InsurancePaymentList"]["Items"][number];

export interface Filter {
  from: Day;
  to: Day;
  /** Null: of all clinics. */
  clinic: number | null;
  /** Null: of all groups. */
  group: number | null;
  /** Looked for in what was read. */
  carrier: string;
  /** Only those whose claims don't come to their amount yet. */
  partialOnly: boolean;
}

export const firstFilter = (today: Day): Filter => ({
  from: addDays(today, -10),
  to: today,
  clinic: null,
  group: null,
  carrier: "",
  partialOnly: false,
});

export const queryOf = (
  { from, to, clinic, group }: Filter,
  older?: Day,
): Operations["listInsurancePayments"]["Query"] => ({
  DateFrom: from,
  DateTo: to,
  ...(clinic !== null && { ClinicNum: clinic }),
  ...(group !== null && { PayGroup: group }),
  ...(older && { ItemsBefore: older }),
});

export function shownOf(rows: readonly PaymentRow[], { carrier, partialOnly }: Filter): PaymentRow[] {
  const wanted = carrier.trim().toLowerCase();
  return rows.filter(
    ({ CarrierName = "", IsPartial }) => (!partialOnly || IsPartial) && CarrierName.toLowerCase().includes(wanted),
  );
}

export const countPartial = (rows: readonly PaymentRow[]): number => rows.filter(({ IsPartial }) => IsPartial).length;

export const sumOf = (rows: readonly PaymentRow[]): Cents =>
  rows.reduce((sum, { CheckAmt = 0 }) => sum + toCents(CheckAmt), 0);

/** Older ones go in front: the list runs from the oldest to the newest. */
export function withOlder(rows: readonly PaymentRow[], older: readonly PaymentRow[]): PaymentRow[] {
  const have = new Set(rows.map(({ ClaimPaymentNum }) => ClaimPaymentNum));
  return [...older.filter(({ ClaimPaymentNum }) => !have.has(ClaimPaymentNum)), ...rows];
}
