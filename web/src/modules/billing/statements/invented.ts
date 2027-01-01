// SPDX-License-Identifier: AGPL-3.0-or-later
// For tests only: statements and runs with invented names and numbers.
import type { Row } from "./list";
import type { Run } from "./run";

export const row = (StatementNum: number, more: Partial<Row> = {}): Row => ({
  StatementNum,
  ETag: '"1"',
  PatNum: 911,
  LName: "Demo",
  FName: "Jon",
  MiddleI: "",
  Preferred: "",
  ClinicNum: null,
  BillingType: 631,
  IsSent: false,
  DateSent: "2026-12-31",
  Mode_: "Mail",
  StatementType: "NotSet",
  LimitedCustomFamily: "None",
  SuperFamily: null,
  DateLastStatement: "2026-12-01",
  BalTotal: 424.8,
  InsEst: 212.4,
  PayPlanDue: 0,
  ...more,
});

export const run = (more: Partial<Run> = {}): Run => ({
  RunNum: 5,
  JobNum: 1,
  Kind: "Send",
  State: "Succeeded",
  StatementsTotal: 0,
  StatementsDone: 0,
  Created: 0,
  Printed: 0,
  Emailed: 0,
  SentElectronically: 0,
  Skipped: [],
  ...more,
});
