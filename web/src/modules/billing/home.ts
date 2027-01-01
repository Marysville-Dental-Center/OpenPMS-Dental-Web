// SPDX-License-Identifier: AGPL-3.0-or-later
// What waits in Billing: the lines of the page, in the groups that one works through.
import type { Permission } from "../../app/rights";
import type { IconName } from "../../ui/Icon";

export interface Line {
  name: string;
  /** What one does there. */
  what: string;
  /** The place, and its address where it is more than that. */
  place: string;
  icon: IconName;
  needs?: Permission;
  /** The one number that a cheap read gives today. */
  counts?: "statements";
}

export const groups: readonly { title: string; lines: readonly Line[] }[] = [
  {
    title: "Claims",
    lines: [
      {
        name: "Send Claims",
        what: "Wait to be sent, and sent",
        place: "claims-send",
        icon: "mail",
        needs: "ClaimSend",
      },
      {
        name: "Claims held",
        what: "Wait for something, or for an answer at a payer's site",
        place: "held-claims",
        icon: "lock",
        needs: "ClaimSend",
      },
      { name: "Ortho Auto Claims", what: "Due this month", place: "ortho-claims", icon: "appointments" },
    ],
  },
  {
    title: "Patients",
    lines: [
      {
        name: "Statements",
        what: "Created and not sent",
        place: "billing",
        icon: "letter",
        needs: "Billing",
        counts: "statements",
      },
      { name: "Charges", what: "Finance, late and repeating charges", place: "billing-charges", icon: "clock" },
      { name: "CC Recurring Charges", what: "Saved cards that are due", place: "recurring-cards", icon: "account" },
      { name: "Collections", what: "Accounts that are late, and the agency", place: "collections", icon: "person" },
    ],
  },
  {
    title: "Insurance payments",
    lines: [
      { name: "ERAs", what: "Received, and not finished", place: "eras", icon: "insurance", needs: "InsPayCreate" },
      {
        name: "Batch Insurance",
        what: "Checks and their claims",
        place: "insurance-payments",
        icon: "check",
        needs: "InsPayCreate",
      },
    ],
  },
  {
    title: "Money received",
    lines: [
      {
        name: "Card Transactions",
        what: "Cards charged, and those in doubt",
        place: "card-transactions",
        icon: "account",
      },
      {
        name: "Deposits",
        what: "Payments for a deposit slip",
        place: "deposits",
        icon: "manage",
        needs: "DepositSlips",
      },
    ],
  },
];

export const reports = [
  { name: "Procs Not Billed", address: "/reports/procedures-not-billed-to-insurance" },
  { name: "Outstanding claims", address: "/reports/outstanding-insurance-claims" },
] as const;
