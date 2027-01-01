// SPDX-License-Identifier: AGPL-3.0-or-later
// For tests only: ERAs with invented payers, names and numbers.
import type { Choice } from "./choice";
import type { Preview } from "./entry";
import type { Era, EraClaim, EraProcedure, Message } from "./era";
import type { EraRow } from "./list";

export const eraRow = (EtransNum: number, more: Partial<EraRow> = {}): EraRow => ({
  EtransNum,
  PayerName: "Sample Insurance",
  TransRefNum: "88120455",
  InsPaid: 1205.4,
  ControlId: "000041207",
  PaymentMethodCode: "CHK",
  PatientName: "(8)",
  Status: "Unprocessed",
  AutoProcessed: "None",
  UnknownAmounts: [],
  Unreadable: null,
  DateTimeTrans: "2026-12-30T07:10:00-08:00",
  Note: "",
  ClinicNums: [],
  ...more,
});

const name = (LName: string, FName: string) => ({
  LName,
  FName,
  MiddleName: "",
  Suffix: "",
  SubscriberId: "",
  SubscriberIdKind: "",
});

export const procedure = (SegmentIndex: number, more: Partial<EraProcedure> = {}): EraProcedure => ({
  SegmentIndex,
  ProcNum: null,
  Procedure: null,
  CodeAdjudicated: "EX003",
  CodeBilled: "EX003",
  Fee: 60,
  Paid: 48,
  PreauthEstimate: 0,
  PatientResponsibility: 0,
  PatientPortion: 0,
  Deductible: 0,
  Writeoff: 12,
  Allowed: 48,
  DateServiceFrom: "2026-12-16",
  DateServiceTo: "2026-12-16",
  PlanNum: null,
  Ordinal: null,
  Adjustments: [],
  Remarks: [],
  Supplemental: [],
  UnknownAmounts: [],
  ...more,
});

export const matched = (ClaimNum: number, more: Partial<NonNullable<EraClaim["Claim"]>> = {}) => ({
  ClaimNum,
  PatNum: 912,
  ClinicNum: null,
  ClaimType: "P",
  ClaimStatus: "S",
  DateService: "2026-12-16",
  ClaimFee: 95,
  PlanNum: 31,
  CarrierName: "Sample Insurance",
  ...more,
});

/** Found by itself, and not entered yet. */
export const eraClaim = (ClpSegmentIndex: number, more: Partial<EraClaim> = {}): EraClaim => ({
  ClpSegmentIndex,
  ProviderNpi: null,
  ControlNumber: "48809",
  PayerControlNumber: "P7004",
  Status: { Code: "1", Descript: "Processed, primary" },
  IsPreauth: false,
  IsReversal: false,
  Fee: 95,
  Paid: 76,
  PreauthEstimate: 0,
  PatientResponsibility: 0,
  PatientPortion: 0,
  Deductible: 0,
  Writeoff: 19,
  Allowed: 76,
  Patient: name("Model", "Carla"),
  Subscriber: name("", ""),
  DateServiceFrom: "2026-12-16",
  DateServiceTo: "2026-12-16",
  DatePayerReceived: null,
  Adjustments: [],
  Adjudication: [],
  Supplemental: [],
  Procedures: [],
  SplitWith: [],
  MatchKind: "Found",
  Claim: matched(501),
  DoNamesDiffer: false,
  IsEntered: false,
  NotEnteredPaid: 0,
  MayBeEntered: false,
  IsSupplemental: false,
  CarcHolds: [],
  UnknownAmounts: [],
  ...more,
});

export const message = (more: Partial<Message> = {}): Message => ({
  TransactionSet: "0001",
  Handling: { Code: "I", Descript: "Payment with remittance" },
  Amount: 1205.4,
  IsCredit: true,
  Method: { Code: "CHK", Descript: "Check" },
  AccountDigits: "",
  DateEffective: "2026-12-30",
  TraceNumber: "88120455",
  Payer: { Name: "Sample Insurance", Number: "SAMPLE1", Address: "", City: "", State: "", Zip: "", Contacts: [] },
  Payee: { Name: "Example Dental", NumberKind: "NPI", Number: "1000000004" },
  Claims: [],
  ProviderAdjustments: [],
  ClaimsPaidSum: 1230.4,
  ProviderAdjustmentsSum: 25,
  Difference: 0,
  NotRead: [],
  Unreadable: [],
  UnknownAmounts: [],
  ...more,
});

export const era = (more: Partial<Era> = {}): Era => ({
  Etrans: { EtransNum: 700, Note: "", ETag: '"1"' },
  Summary: null,
  Choices: [],
  ChoicesReason: null,
  ChoicesWords: null,
  Message: message(),
  DeleteRefusal: null,
  AutoProcessRefusal: null,
  BatchRefusal: null,
  People: [],
  Covers: { PatNums: [] },
  ...more,
});

export const choice = (ClaimNum: number, more: Partial<Choice> = {}): Choice => ({
  ...matched(ClaimNum),
  Ordinal: 1,
  IsSameFee: null,
  IsSameDate: null,
  IsSamePlan: null,
  IsLikely: false,
  Procedures: [],
  ...more,
});

type PreviewRow = Preview["Rows"][number];
export const previewRow = (ClaimProcNum: number, more: Partial<PreviewRow> = {}): PreviewRow => ({
  RowKey: "",
  ClaimProcNum,
  ProcNum: ClaimProcNum + 100,
  Status: "Received",
  FeeBilled: 60,
  ProcFee: 60,
  DedApplied: 0,
  AllowedOverride: 48,
  InsPayAmt: 48,
  InsPayEst: 48,
  WriteOff: 12,
  Remarks: "",
  IsNew: true,
  ClaimPaymentTracking: 0,
  ClaimPaymentNum: 0,
  Stored: { DedApplied: 0, AllowedOverride: null, InsPayAmt: 0, InsPayEst: 48, WriteOff: 0 },
  MayEditWriteOff: true,
  UnknownAmounts: [],
  ...more,
});

/** Two procedures, 95.00 billed and 76.00 paid, as the payer's message has them. */
export const preview = (more: Partial<Preview> = {}): Preview => ({
  IsSupplemental: false,
  InsPayPlanNum: null,
  HasAllowedFeeSched: false,
  CanLeaveOutWriteOffs: false,
  IncludeWriteOffs: true,
  WithoutRow: [],
  Unreadable: [],
  Rows: [
    previewRow(1),
    previewRow(2, { FeeBilled: 35, ProcFee: 35, AllowedOverride: 28, InsPayAmt: 28, InsPayEst: 28, WriteOff: 7 }),
  ],
  ...more,
});
