// SPDX-License-Identifier: AGPL-3.0-or-later
// For tests only: insurance payments with invented carriers, names and numbers.
import type { Settings } from "./edit";
import type { PaymentRow } from "./list";
import type { Attached, Outstanding, Payment } from "./payment";

export const split = (ClaimNum: number, more: Partial<Outstanding> = {}): Outstanding => ({
  ClaimNum,
  PatNum: 912,
  PatName: "Demo, Ines",
  CarrierName: "Pattern Mutual",
  DateService: "2026-12-15",
  ProvTreat: 7,
  ClinicNum: null,
  ClaimStatus: "R",
  ClaimIdentifier: `D${ClaimNum}`,
  FeeBilled: 240,
  InsPayAmt: 152,
  ...more,
});

export const attached = (ClaimNum: number, PaymentRow: number, more: Partial<Outstanding> = {}): Attached => ({
  ...split(ClaimNum, more),
  PaymentRow,
});

export const paymentRow = (ClaimPaymentNum: number, more: Partial<PaymentRow> = {}): PaymentRow => ({
  ClaimPaymentNum,
  CheckDate: "2026-12-31",
  CheckAmt: 540,
  CheckNum: "20418",
  CarrierName: "Pattern Mutual",
  IsPartial: false,
  PayType: 61,
  PayGroup: 71,
  Note: "",
  HasEob: false,
  ...more,
});

/** 540.00 paid, and two claims with 304.00 attached. */
export const payment = (more: Partial<Payment> = {}, of: Partial<Payment["ClaimPayment"]> = {}): Payment => ({
  ClaimPaymentNum: 88,
  ClaimPayment: {
    ClaimPaymentNum: 88,
    CheckDate: "2026-12-31",
    DateIssued: "2026-12-29",
    CheckAmt: 540,
    CheckNum: "20418",
    BankBranch: "",
    CarrierName: "Pattern Mutual",
    Note: "",
    ClinicNum: null,
    DepositNum: null,
    IsPartial: true,
    PayType: 61,
    PayGroup: 71,
    ETag: '"1"',
    ...of,
  },
  HasEob: false,
  Deposit: null,
  Claims: [attached(1, 1), attached(2, 2)],
  TotalAttached: 304,
  Covers: { PatNums: [912] },
  ...more,
});

export const settings = (more: Partial<Settings> = {}): Settings => ({
  today: "2026-12-31",
  hasClinics: false,
  clinic: null,
  types: [
    { num: 61, isLeftOut: false },
    { num: 62, isLeftOut: true },
  ],
  groups: [71, 72],
  isTypeLeftOpen: false,
  isAutoDeposit: false,
  allowFutureInsPayments: false,
  futureTransDatesAllowed: false,
  required: [],
  ...more,
});
