// SPDX-License-Identifier: AGPL-3.0-or-later
// To which filter each kind of entry belongs. Each has one beside "All", so that somebody who goes through them has seen everything.
import type { Schemas } from "../../api/types";

export const filters = ["All", "Charges", "Payments", "Claims", "Notes"] as const;
export type Filter = (typeof filters)[number];
type Own = Exclude<Filter, "All">;

const ofEntries: Readonly<Record<Schemas["AccountEntryType"], Own>> = {
  Procedure: "Charges",
  // They change what a treatment costs, upwards or downwards. Nobody has paid anything.
  Adjustment: "Charges",
  Payment: "Payments",
  // Money from the insurance. Its claim says what was paid on it, so it isn't there a second time.
  InsPayment: "Payments",
  Claim: "Claims",
  // What is due by a plan, and what went over to one.
  PayPlan: "Charges",
  PayPlanCharge: "Charges",
  PayPlanCredit: "Charges",
  // They have no amount and say what was sent, and when.
  Statement: "Notes",
};

const ofCommunication: Readonly<Record<Schemas["AccountCommRow"]["Type"], Own>> = {
  Commlog: "Notes",
  Email: "Notes",
  Questionnaire: "Notes",
  Sheet: "Notes",
};

export const filterOfEntry = (type: Schemas["AccountEntryType"]): Own => ofEntries[type];
export const filterOfCommunication = (type: Schemas["AccountCommRow"]["Type"]): Own => ofCommunication[type];

/** The balance from before the first day has no kind: it stands above all entries only. */
export const isIn = (filter: Filter, type: Schemas["AccountEntryType"] | undefined): boolean =>
  filter === "All" || (type !== undefined && filterOfEntry(type) === filter);
