// SPDX-License-Identifier: AGPL-3.0-or-later
// For tests only: what Anna and Ben Sample owe. Everything in it is invented.
import type { Schemas } from "../../../api/types";
import type { Charge, Payer } from "./splits";

export const payer: Payer = { PatNum: 1, ClinicNum: 0, ProvNum: 91 };

const charge = (Type: Charge["Type"], Left: number, more: Partial<Charge> = {}): Charge => ({
  Type,
  Date: "2026-12-16",
  PatNum: 1,
  ProvNum: 91,
  ClinicNum: null,
  AmountOriginal: Left,
  AmountAvailable: Left,
  LeftAttached: Left,
  Left,
  Splits: [],
  OnPlans: [],
  ...more,
});
type Work = NonNullable<Charge["Procedure"]>;
export const work = (ProcNum: number, Left: number, more: Partial<Charge> = {}, of: Partial<Work> = {}): Charge =>
  charge("Procedure", Left, {
    ProcNum,
    AmountOriginal: 320,
    Procedure: {
      ProcStatus: "C",
      CodeNum: 1,
      ToothNum: "19",
      Surf: "MO",
      Descript: "Made-up filling",
      Fee: 320,
      Tax: 0,
      WriteOff: 26,
      WriteOffEst: 0,
      InsPaid: 195.2,
      InsEst: 0,
      Adjusted: 0,
      PatientPaid: 60,
      IsOrthoLinked: false,
      ...of,
    },
    ...more,
  });
export const adjusted = (AdjNum: number, Left: number, more: Partial<Charge> = {}): Charge =>
  charge("Adjustment", Left, { AdjNum, AdjType: 31, ...more });
export const ofPlan = (PayPlanChargeNum: number, Left: number, more: Partial<Charge> = {}): Charge =>
  charge("PayPlanCharge", Left, { PayPlanChargeNum, PayPlanNum: 15, Guarantor: 2, PlanPart: "Principal", ...more });

/** 38.80, 14.35 and 12.85, the oldest first, and planned work. */
export const owed: readonly Charge[] = [
  work(11, 38.8, { Date: "2026-09-15" }),
  adjusted(12, 14.35, { Date: "2026-11-05" }),
  work(13, 12.85, { PatNum: 2 }),
  work(14, 200, { Date: null }, { ProcStatus: "TP" }),
];

type Window = Schemas["PaymentEditWindow"];
const someone = (PatNum: number, FName: string) => ({
  PatNum,
  LName: "Sample",
  FName,
  MiddleI: "",
  Preferred: "",
  Guarantor: 1,
  PriProv: 91,
  ClinicNum: null,
  PatStatus: "Patient" as const,
  IsInFamily: true,
  IsInSuperFamily: false,
  IsMerged: false,
});
/** Of a payment that isn't there yet. */
export const windowOf = (more: Partial<Window> = {}): Window => {
  const Patients = [someone(1, "Anna"), someone(2, "Ben")];
  const Covers = { PatNums: [1, 2] } as Window["Covers"];
  return {
    PatNum: 1,
    Payment: null,
    WholeETag: null,
    Splits: [],
    CardTransactions: [],
    OnlineTransaction: null,
    RecurringChargeNum: null,
    Deposit: null,
    Accounting: null,
    Patients,
    HasSuperFamily: false,
    PayPlans: [],
    CreditCards: [],
    AccountCharges: {
      PatNum: 1,
      Scope: "Family",
      IsTransfer: false,
      Charges: [...owed],
      SettledLeftOut: 0,
      Credits: [],
      ClaimPaysAsTotal: [],
      Unearned: [],
      Problems: [],
      CanTransfer: null,
      CanTransferFifo: null,
      Patients,
      Covers,
    },
    Covers,
    ...more,
  };
};
