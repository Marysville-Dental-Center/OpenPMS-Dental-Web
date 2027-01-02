// SPDX-License-Identifier: AGPL-3.0-or-later
// Edit Claim Procedure: one procedure for one insurance, as an estimate or on a claim. What can be changed of it, what is checked, and what
// goes out. The estimate itself is worked out by the API (`previewClaimEstimates`, `OnlyRow`).
import type { Operations, Schemas } from "../../../api/types";
import type { Faults } from "../../../app/form";
import type { Rights } from "../../../app/rights";
import type { Blocked } from "../../../ui/Button";
import type { Day } from "../../../ui/dates";
import { type Cents, toDollars } from "../../../ui/money";
import type { Lists } from "../lists";
import { cents, withLines } from "../words";
import { type ClaimProc, feeOf } from "./claim-rows";

export type Window = Schemas["ClaimProcEditData"];
type Status = Schemas["ClaimProcStatus"];
type Body = Operations["saveClaimProc"]["Body"];
/** From where it was opened: on the claim the amounts that the payer gave can be changed, from the procedure only to be read. */
export type From = "claim" | "procedure";

/** What the API stores as -1: nobody typed one. */
const blank = -1;
/** Typed over what was worked out. Empty: what was worked out counts. */
export const overrides = [
  "AllowedOverride",
  "CopayOverride",
  "DedEstOverride",
  "PaidOtherInsOverride",
  "InsEstTotalOverride",
  "WriteOffEstOverride",
] as const;
export type Override = (typeof overrides)[number];
const amounts = ["FeeBilled", "DedApplied", "InsPayEst", "InsPayAmt", "WriteOff"] as const;
export type Amount = (typeof amounts)[number];

export interface RowFields extends Record<Override, Cents | null>, Record<Amount, Cents> {
  Status: Status;
  NoBillIns: boolean;
  ProvNum: number | null;
  ClaimPaymentTracking: number | null;
  PayPlanNum: number | null;
  DateCP: Day | null;
  CodeSent: string;
  Remarks: string;
  /** As it is typed. */
  PercentOverride: string;
}

const typedOver = (amount: number | undefined): Cents | null =>
  amount === undefined || amount === blank ? null : cents(amount);

export const rowFields = (row: ClaimProc): RowFields => ({
  Status: row.Status ?? "Estimate",
  NoBillIns: row.NoBillIns ?? false,
  ProvNum: row.ProvNum || null,
  ClaimPaymentTracking: row.ClaimPaymentTracking || null,
  PayPlanNum: row.PayPlanNum || null,
  DateCP: row.DateCP ?? null,
  CodeSent: row.CodeSent ?? "",
  Remarks: withLines(row.Remarks ?? ""),
  PercentOverride: (row.PercentOverride ?? blank) === blank ? "" : String(row.PercentOverride),
  AllowedOverride: typedOver(row.AllowedOverride),
  CopayOverride: typedOver(row.CopayOverride),
  DedEstOverride: typedOver(row.DedEstOverride),
  PaidOtherInsOverride: typedOver(row.PaidOtherInsOverride),
  InsEstTotalOverride: typedOver(row.InsEstTotalOverride),
  WriteOffEstOverride: typedOver(row.WriteOffEstOverride),
  FeeBilled: cents(row.FeeBilled),
  DedApplied: cents(row.DedApplied),
  InsPayEst: cents(row.InsPayEst),
  InsPayAmt: cents(row.InsPayAmt),
  WriteOff: cents(row.WriteOff),
});

// ---- Kinds ------------------------------------------------------------------------------------------------------------------------------

export const isCapitation = (status: Status): boolean => status === "CapEstimate" || status === "CapComplete";
export const isPaidStatus = (status: Status): boolean => status === "Received" || status === "Supplemental";
const planOf = ({ InsPlans, ClaimProc }: Window) => InsPlans.find((one) => one.PlanNum === ClaimProc.PlanNum);
export const isOfCapitation = (window: Window): boolean => planOf(window)?.PlanType === "c";

export interface Parts {
  /** Its overrides, with what was worked out. */
  estimate: boolean;
  /** What the claim has of it. */
  claim: boolean;
  /** Only fee, copay and write-off. */
  isCapitation: boolean;
  /** History of an insurance before: only its days. */
  isHistory: boolean;
}

/** Which parts show. What isn't billed to this insurance has no amounts. */
export function partsOf(window: Window, { Status, NoBillIns }: Pick<RowFields, "Status" | "NoBillIns">): Parts {
  const { ClaimNum, ProcNum } = window.ClaimProc;
  const isCap = isCapitation(Status) && !ClaimNum;
  const isHistory = Status === "InsHist" && !ClaimNum;
  const isBilled = !NoBillIns || isCapitation(Status);
  return {
    estimate: Boolean(ProcNum) && isBilled && !isHistory,
    claim: Boolean(ClaimNum) && isBilled,
    isCapitation: isCap,
    isHistory,
  };
}

// ---- Status -----------------------------------------------------------------------------------------------------------------------------

export const statusNames: readonly { value: Status; text: string }[] = [
  { value: "Estimate", text: "Estimate" },
  { value: "NotReceived", text: "Not Received" },
  { value: "Received", text: "Received" },
  { value: "Preauth", text: "PreAuthorization" },
  { value: "Supplemental", text: "Supplemental" },
  { value: "CapClaim", text: "CapClaim" },
  { value: "CapEstimate", text: "CapEstimate" },
  { value: "CapComplete", text: "CapComplete" },
  { value: "InsHist", text: "InsHist" },
];
const ofCapitation: ReadonlySet<Status> = new Set(["CapClaim", "CapEstimate", "CapComplete", "Preauth"]);
const ofOthers: ReadonlySet<Status> = new Set([
  "Estimate",
  "NotReceived",
  "Received",
  "Supplemental",
  "Preauth",
  "InsHist",
]);
const planKinds: Readonly<Record<string, string>> = {
  p: "PPO percentage",
  f: "flat co-pay",
  c: "capitation",
};

/** Why this status can't be chosen; nothing when it can. In the words of the Windows app. */
export function statusFault(next: Status, window: Window): string | undefined {
  const { ClaimProc: row, OtherClaimProcsOfClaim } = window;
  const was = row.Status ?? "Estimate";
  if (next === was) return undefined;
  const type = planOf(window)?.PlanType ?? "";
  const kind = planKinds[type] ?? "category percentage";
  const wasEstimate = was === "Estimate" || was === "InsHist";
  if (!wasEstimate && (next === "Estimate" || next === "InsHist"))
    return "What is on a claim doesn't become an estimate.";
  const isAlone = !OtherClaimProcsOfClaim.some((one) => one.ProcNum === row.ProcNum && one.Status !== "Supplemental");
  if (was === "Supplemental" && !isAlone)
    return "Cannot change the status of a supplemental claim procedure when there is at least one claim procedure of a different status. There should be a maximum of one claim procedure of status received for each procedure in the claim.";
  if (type === "c" && row.ClaimNum && next !== "CapClaim")
    return "A capitation insurance plan is associated with this claim procedure. This claim procedure is currently part of a claim. CapClaim is the only valid status for this scenario.";
  if (row.ClaimPaymentNum && type !== "c" && !isPaidStatus(next))
    return `This claim procedure is attached to an insurance payment. Since the insurance plan is a ${kind} plan, you may only set the status to Received or Supplemental.`;
  if (!(type === "c" ? ofCapitation : ofOthers).has(next))
    return `A ${kind} insurance plan is associated with this claim procedure. To change the status to a different option, you must change the plan type.`;
  return undefined;
}

/** Why the status stays as it is. */
function statusHold(window: Window): string | undefined {
  const { ClaimProc: row, Procedure } = window;
  const was = row.Status ?? "Estimate";
  const isCap = isOfCapitation(window);
  if (Procedure?.ProcNumLab) return "The status of a lab is that of its procedure.";
  if (row.ClaimPaymentNum && (isCap || !["CapComplete", "CapClaim", "CapEstimate"].includes(was)))
    return "It is attached to an insurance check.";
  if (isCap && isCapitation(was)) return "A capitation estimate keeps its status.";
  return !isCap && (was === "Estimate" || was === "InsHist")
    ? "An estimate becomes part of a claim with New Claim."
    : undefined;
}

// ---- What can be changed ----------------------------------------------------------------------------------------------------------------

/** Whether it can't be changed. */
const isOff = ({ needs, why }: Blocked): boolean => Boolean(needs || why);
const firstOf = (...all: readonly Blocked[]): Blocked => all.find(isOff) ?? {};

export interface Holds {
  /** Nothing can be saved, and why. */
  save: Blocked;
  delete: Blocked;
  status: string | undefined;
  noBill: boolean;
  provider: boolean;
  paymentDay: boolean;
  /** Code Sent and Fee Billed. */
  billed: boolean;
  insPay: boolean;
  /** Deductible and the payer's estimate. */
  ofClaim: boolean;
  writeOff: boolean;
  writeOffEst: boolean;
  isOnCheck: boolean;
  /** The insurance payment plan. */
  payPlan: string | undefined;
  /** The overrides of copay and percentage. */
  copayAndPercent: string | undefined;
}

/** A row of an insurance payment that is being entered. The form gives back what was changed, and nothing of it is stored before the payment is. */
export interface OfPayment {
  /** The payment begins on this row: no payment stood on it before. */
  isNew: boolean;
  /** Why no write-off can be typed. */
  writeOffWhy?: string | undefined;
  /** What each row becomes follows from the kind of payment. Only the total of a capitation plan is chosen. That of an ERA takes none. */
  givesStatus?: boolean;
  /** The payment says of each row on which plan it is paid. That of an ERA doesn't. */
  takesPlan?: boolean;
}
/** What a row can become by a payment. */
export const paymentStatuses: ReadonlySet<Status> = new Set(["Received", "Supplemental", "Preauth", "CapClaim"]);

/** What a payment doesn't take with it, in the words of the Windows app. */
const beforePayment = "Change this in Edit Claim, before the payment.";
const byPayment = "The payment itself gives the status.";
/** A capitation plan's total can be received or a capitation claim. */
const isTotalOfCapitation = (window: Window): boolean =>
  !window.ClaimProc.ProcNum && !window.ClaimProc.ClaimProcNum && isOfCapitation(window);
function statusHoldIn(window: Window, { givesStatus }: OfPayment): string | undefined {
  if (!givesStatus) return beforePayment;
  return isTotalOfCapitation(window) ? statusHold(window) : byPayment;
}

export function rowHolds(
  window: Window,
  from: From,
  { missing }: Pick<Rights, "missing">,
  ofPayment?: OfPayment,
): Holds {
  const { ClaimProc: row, Claim, Procedure } = window;
  const day = (of: string | null | undefined) => (of ? { day: of.slice(0, 10) } : {});
  const status = row.Status ?? "Estimate";
  const isOnCheck = Boolean(row.ClaimPaymentNum);
  const isSent = Claim?.ClaimStatus === "S" || Claim?.ClaimStatus === "R";
  const entered = Procedure?.ProcDate ? (Procedure.DateEntryC ?? row.SecDateEntry) : row.SecDateEntry;
  const writeOff = missing("InsWriteOffEdit", day(entered));
  const received = row.ClaimNum && isPaidStatus(status) ? missing("ClaimProcReceivedEdit", day(row.DateEntry)) : {};
  const sent = isSent ? missing("ClaimSentEdit", day(Claim?.DateSent)) : {};
  const isPaid =
    isOnCheck || (!ofPayment?.isNew && ["CapComplete", "Received", "Supplemental", "InsHist"].includes(status));
  const payment = isPaid ? missing("InsPayEdit", day(row.DateCP)) : {};
  // From the procedure it also takes the right to change that.
  const existing = Procedure?.ProcStatus === "EO" || Procedure?.ProcStatus === "EC";
  const isDone = existing || Procedure?.ProcStatus === "C";
  const ofProcedure: Blocked =
    from === "claim"
      ? {}
      : Procedure?.IsLocked
        ? { why: "The procedure is locked." }
        : isDone
          ? missing(
              existing ? "ProcExistingEdit" : "ProcCompleteEdit",
              day(existing ? Procedure?.DateEntryC : Procedure?.ProcDate),
            )
          : {};
  const isTransfer: Blocked = row.IsTransfer
    ? { why: "It is part of an income transfer, and can only be deleted." }
    : {};
  const all = firstOf(isTransfer, received, sent, ofProcedure, payment);
  const isReadHere = from === "procedure" && Boolean(row.ClaimNum);
  const isAttached = status === "Received" || status === "NotReceived" || status === "CapClaim";
  const pays = row.InsPayAmt ? missing("InsPayEdit", day(row.DateCP)) : missing("InsPayCreate");
  return {
    save: all,
    delete: firstOf(
      ofPayment && row.ClaimProcNum ? { why: "It is stored on the claim, and is deleted there." } : {},
      received,
      sent,
      ofProcedure,
      isOnCheck ? { why: "It is attached to an insurance check." } : payment,
      writeOff,
    ),
    status: ofPayment ? statusHoldIn(window, ofPayment) : statusHold(window),
    noBill: Boolean(row.ClaimNum),
    provider: Boolean(row.ClaimNum) && isAttached && isOff(missing("ClaimProcClaimAttachedProvEdit")),
    paymentDay: isOnCheck,
    billed: isReadHere || isOff(missing("ClaimProcFieldsBilledToInsEdit")),
    insPay: isReadHere || isOnCheck || isOff(pays),
    ofClaim: isReadHere,
    writeOff: isReadHere || isOff(writeOff) || Boolean(ofPayment?.writeOffWhy),
    writeOffEst: isOff(writeOff),
    isOnCheck,
    payPlan: ofPayment && !ofPayment.takesPlan ? beforePayment : undefined,
    copayAndPercent: ofPayment && beforePayment,
  };
}

// ---- Checks -----------------------------------------------------------------------------------------------------------------------------

/** 0 to 100, or empty; null when it is none. */
export function readOwnPercent(text: string): number | null {
  const words = text.trim().replace(/\s*%$/, "");
  if (!words) return blank;
  return /^\d{1,3}$/.test(words) && Number(words) <= 100 ? Number(words) : null;
}

export function rowFaults(
  mine: RowFields,
  before: RowFields,
  window: Window,
  { today, mayBeLater }: { today: Day; mayBeLater: boolean },
): Faults<RowFields> {
  const { ClaimProc: row, OtherClaimProcsOfClaim, IsOrthoLinked } = window;
  const isMoney = ["Received", "Supplemental", "CapClaim", "CapComplete"].includes(mine.Status);
  const others = OtherClaimProcsOfClaim.filter(
    (one) => one.ProcNum === row.ProcNum && isPaidStatus(one.Status ?? "Estimate"),
  ).reduce((sum, one) => sum + cents(one.WriteOff), 0);
  const ofEstimate = [...overrides, "PercentOverride", "InsPayEst"] as const;
  const isEstimateChanged = ofEstimate.some((name) => mine[name] !== before[name]);
  return {
    PercentOverride:
      readOwnPercent(mine.PercentOverride) === null
        ? "Enter a whole number from 0 to 100."
        : IsOrthoLinked && isEstimateChanged
          ? "Cannot edit estimate information for procedures attached to ortho cases."
          : null,
    DateCP:
      !mine.DateCP && before.DateCP
        ? "Please enter a date."
        : mine.DateCP && mine.DateCP > today && !mayBeLater && isMoney
          ? "Payment date cannot be for the future."
          : null,
    WriteOff:
      mine.WriteOff < 0 && mine.Status !== "Supplemental"
        ? "Only supplemental payments may have a negative write-off amount."
        : others + mine.WriteOff < 0
          ? "The current write-off value will cause the procedure's total write-off to be negative."
          : null,
  };
}

// ---- What goes out ----------------------------------------------------------------------------------------------------------------------

const sentOverride = (amount: Cents | null): number => (amount === null ? blank : toDollars(amount));

/** What was changed, in the API's members. */
export type RowChanges = Body;
/** Of all fields, or of those that somebody changed. */
export function rowBody(fields: Partial<RowFields>): Body {
  const body: Record<string, unknown> = {};
  for (const [name, value] of Object.entries(fields)) {
    if ((overrides as readonly string[]).includes(name)) body[name] = sentOverride(value as Cents | null);
    else if ((amounts as readonly string[]).includes(name)) body[name] = toDollars(value as Cents);
    else if (name === "PercentOverride") body[name] = readOwnPercent(value as string) ?? blank;
    else body[name] = value;
  }
  return body as Body;
}

/** What an estimate changes of the row by itself. */
const worked = [
  "BaseEst",
  "InsEstTotal",
  "CopayAmt",
  "DedEst",
  "Percentage",
  "PaidOtherIns",
  "WriteOffEst",
  "EstimateNote",
] as const;
export type Worked = Pick<ClaimProc, (typeof worked)[number]>;
/** With what somebody typed goes what the API has worked out from it, as far as it is another than the stored one. */
export const workedBody = (stored: ClaimProc, estimate: ClaimProc | undefined): Worked =>
  estimate
    ? Object.fromEntries(worked.filter((name) => estimate[name] !== stored[name]).map((name) => [name, estimate[name]]))
    : {};

/** Whether the API works out an estimate for it. */
export const hasEstimate = ({ ClaimProc: row, Procedure }: Window, { Status, NoBillIns }: RowFields): boolean =>
  Boolean(row.ProcNum) &&
  !Procedure?.ProcNumLab &&
  !row.IsTransfer &&
  !row.IsOverpay &&
  (!NoBillIns || isCapitation(Status));

/** The question for it: the stored row with what is typed. What was used already counts only from the procedure. */
export function previewOf(
  { ClaimProc: row, PatNum }: Window,
  changes: Partial<RowFields>,
  from: From,
): Operations["previewClaimEstimates"]["Body"] {
  return {
    PatNum,
    Procedures: [{ ProcNum: row.ProcNum ?? null, Procedure: {} }],
    ClaimProcs: [
      {
        ClaimProcNum: row.ClaimProcNum ?? null,
        ProcIndex: 0,
        PlanNum: row.PlanNum ?? 0,
        InsSubNum: row.InsSubNum ?? 0,
        ...rowBody(changes),
      },
    ],
    History: from === "procedure",
    OnlyRow: true,
  } as Operations["previewClaimEstimates"]["Body"];
}

/** The same for a row of a payment: as it stands there, with what is typed. What the payment makes isn't stored yet. */
export function paymentRowPreview(
  { ClaimProc: row, PatNum }: Window,
  mine: RowFields,
): Operations["previewClaimEstimates"]["Body"] {
  return {
    PatNum,
    Procedures: [{ ProcNum: row.ProcNum ?? null, Procedure: {} }],
    ClaimProcs: [
      {
        ...Object.fromEntries(worked.flatMap((name) => (row[name] === undefined ? [] : [[name, row[name]]]))),
        ...rowBody(mine),
        ProcDate: row.ProcDate ?? null,
        ClaimProcNum: row.ClaimProcNum || null,
        ProcIndex: 0,
        PlanNum: row.PlanNum ?? 0,
        InsSubNum: row.InsSubNum ?? 0,
      },
    ],
    History: false,
    OnlyRow: true,
  } as Operations["previewClaimEstimates"]["Body"];
}

/** An allowed amount above the fee, and a deductible above the estimate, come back from the API as what is possible. */
export const limited = (mine: RowFields, estimate: ClaimProc | undefined): Partial<RowFields> =>
  estimate
    ? Object.fromEntries(
        (["AllowedOverride", "DedEstOverride"] as const)
          .filter((name) => estimate[name] !== undefined && typedOver(estimate[name]) !== mine[name])
          .map((name) => [name, typedOver(estimate[name])]),
      )
    : {};

/** Of a capitation row the write-off follows the copay: what the fee is above it. */
export function capitationWriteOff(window: Window, copay: Cents | null): Cents {
  const own = copay ?? typedOver(window.ClaimProc.CopayAmt) ?? 0;
  return Math.max(0, cents(window.Procedure?.ProcFee) - own);
}

/** What is left for the patient, as if this insurance were alone. */
export function patientPortion(window: Window, mine: RowFields, estimate: ClaimProc): Cents {
  const fee = feeOf(window.Procedure ?? undefined);
  if (mine.Status === "Preauth") return fee;
  if (["NotReceived", "Estimate", "CapEstimate", "InsHist"].includes(mine.Status)) {
    const writeOff = mine.WriteOffEstOverride ?? typedOver(estimate.WriteOffEst) ?? 0;
    // An estimate that is on no claim has only what was worked out.
    const pays =
      mine.Status === "NotReceived"
        ? mine.InsPayEst
        : (mine.InsEstTotalOverride ?? typedOver(estimate.InsEstTotal) ?? 0);
    return fee - pays - writeOff;
  }
  return fee - mine.InsPayAmt - mine.WriteOff;
}

// ---- Edit Allowed Amt ----------------------------------------------------------------------------------------------------------------------

export interface FeeSchedule {
  FeeSchedNum: number;
  Description: string;
  IsHidden?: boolean;
  IsGlobal?: boolean;
}
const blueBook = "2";

/** The fee schedule that says what the carrier allows, or why it can't be changed here. That of a PPO plan itself needs `Setup`. */
export function allowedSchedule(
  { ClaimProc: { PlanNum }, InsPlans, InsSubs, PatPlans, Procedure }: Window,
  schedules: readonly FeeSchedule[],
  lists: Lists,
): { schedule?: FeeSchedule | undefined; needsSetup?: boolean; why?: string } {
  const plan = InsPlans.find((one) => one.PlanNum === PlanNum);
  if (!plan || !Procedure) return { why: "There is no insurance plan." };
  const first = PatPlans.find((one) => one.Ordinal === 1)?.InsSubNum;
  const isPrimary = InsSubs.find((one) => one.InsSubNum === first)?.PlanNum === PlanNum;
  if (isPrimary && !plan.PlanType && plan.IsBlueBookEnabled && lists.text("AllowedFeeSchedsAutomate") === blueBook)
    return {
      why: "Allowed fee schedules are not used for Out of Network primary dental insurance plans when the Blue Book feature is on.",
    };
  const isPpo = plan.PlanType === "p";
  const number = plan.AllowedFeeSched || (isPpo ? plan.FeeSched : 0);
  if (!plan.AllowedFeeSched && !isPpo)
    return { why: "Plan must either be a PPO type or it must have an 'Allowed' fee schedule set." };
  const schedule = schedules.find((one) => one.FeeSchedNum === number);
  if (!schedule) return { why: "The plan has no fee schedule." };
  if (schedule.IsHidden) return { why: "Allowed fee schedule is hidden, so no changes can be made." };
  return { schedule, needsSetup: !plan.AllowedFeeSched };
}
