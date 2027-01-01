// SPDX-License-Identifier: AGPL-3.0-or-later
// The repeating charges of the patient (docs/pages/account.md, 1.5).
import type { Schemas } from "../../api/types";
import type { Column } from "../../ui/grid/arrange";
import type { Lists } from "./lists";
import { cents, date, plain } from "./words";

export type RepeatCharge = Schemas["RepeatCharge"];

/** By the day on which they begin. Those of one day stay as they came. */
export const inTurn = (charges: readonly RepeatCharge[] = []): readonly RepeatCharge[] =>
  charges.toSorted((one, other) => {
    const [a, b] = [one.DateStart ?? "", other.DateStart ?? ""];
    return a < b ? -1 : a > b ? 1 : 0;
  });

export function repeatTitle(lists: Lists, BillingCycleDay: number | undefined): string {
  const day = Math.max(BillingCycleDay ?? 1, 1);
  return lists.isOn("BillingUseBillingCycleDay") ? `Repeat Charges - Billing Day ${day}` : "Repeat Charges";
}

const noteOf = ({ Npi, ErxAccountId, ProviderName, Note }: RepeatCharge): string =>
  [Npi && `NPI=${Npi}`, ErxAccountId && `ErxAccountId=${ErxAccountId}`, ProviderName, Note].filter(Boolean).join(" ");

export const repeatColumns = (lists: Lists): readonly Column<RepeatCharge>[] => [
  {
    id: "Description",
    head: "Description",
    width: 150,
    grow: 1,
    isWrapped: true,
    text: (row) => lists.find("ProcedureCodes", "ProcCode", row.ProcCode)?.Descript ?? "",
  },
  {
    id: "Amount",
    head: "Amount",
    width: 60,
    align: "right",
    text: (row) => plain(cents(row.ChargeAmt)),
    sortBy: (row) => cents(row.ChargeAmt),
  },
  {
    id: "Start",
    head: "Start Date",
    width: 71,
    align: "center",
    text: (row) => date(row.DateStart),
    sortBy: (row) => row.DateStart ?? null,
  },
  {
    id: "Stop",
    head: "Stop Date",
    width: 71,
    align: "center",
    text: (row) => date(row.DateStop),
    sortBy: (row) => row.DateStop ?? null,
  },
  { id: "Enabled", head: "Enabled", width: 55, align: "center", text: (row) => (row.IsEnabled ? "X" : "") },
  { id: "Note", head: "Note", width: 150, grow: 2, isWrapped: true, text: noteOf },
];
