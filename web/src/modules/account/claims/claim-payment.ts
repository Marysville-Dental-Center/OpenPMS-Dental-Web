// SPDX-License-Identifier: AGPL-3.0-or-later
// Enter Payment on a claim: as a total, by procedure, a supplemental payment, the estimates of a preauthorization, and a payment that was
// entered wrongly, put right. It says with what the
// fields begin, adds up what is typed, and makes what `receiveClaimPayment` is sent. What becomes of it is the API's.
import type { Schemas } from "../../../api/types";
import type { Day } from "../../../ui/dates";
import { type Cents, toDollars } from "../../../ui/money";
import type { Lists } from "../lists";
import { cents } from "../words";
import type { RowChanges } from "./claim-procedure";
import {
  type Amounts,
  amountsOf,
  type ClaimProc,
  type Data,
  feeOf,
  patientPart,
  type Totals,
  totalsOf,
} from "./claim-rows";
import type { Given } from "./payment-row";

type Entry = Schemas["ClaimPaymentEntry"];
type EntryRow = NonNullable<Entry["Procedures"]>[number];
/** `InPlace`: what was entered already is corrected. */
export type Mode = "ByTotal" | "ByProcedure" | "Supplemental" | "InPlace";

/** One row while it is typed. */
export interface PayLine extends Omit<Amounts, "billed"> {
  key: string;
  /** The stored row, or the one that a new row follows. A total has none. */
  of: ClaimProc;
  kind: "stored" | "Total" | "Supplemental";
  billed: Cents;
  fee: Cents;
  /** As it was read, to send only what was changed. */
  insEstBefore: Cents;
  remarks: string;
  tracking: number;
  /** Changed in Edit Claim Procedure, without a field here, and what it was before the first change. */
  more: Beside;
  was: Beside;
}
const beside = [
  "Status",
  "PayPlanNum",
  "ProvNum",
  "DateCP",
  "CodeSent",
  "FeeBilled",
  "DedEstOverride",
  "PaidOtherInsOverride",
  "InsEstTotalOverride",
  "WriteOffEstOverride",
] as const;
type Beside = Pick<EntryRow, (typeof beside)[number]>;

export interface Payment {
  mode: Mode;
  isPreAuth: boolean;
  /** By procedure on a capitation claim: each row stays what it is. */
  isCapitation: boolean;
  lines: readonly PayLine[];
  /** The insurance payment plan that it is paid on; 0 for none. */
  PayPlanNum: number;
  /** Several plans fit: somebody has to choose. */
  payPlans: readonly Schemas["PayPlan"][];
  /** Nobody is asked for a payment plan: each row keeps its own. */
  keepsPlans: boolean;
}
type Begun = { payment: Payment } | { refusal: string };

const isOfProcedure = ({ ProcNum }: ClaimProc): boolean => Boolean(ProcNum);

const line = (of: ClaimProc, data: Data, more: Partial<PayLine> = {}): PayLine => {
  const amounts = amountsOf(of);
  return {
    key: String(of.ClaimProcNum),
    of,
    kind: "stored",
    ...amounts,
    fee: feeOf(data.Procedures.find((one) => of.ProcNum && one.ProcNum === of.ProcNum)),
    insEstBefore: amounts.insEst,
    remarks: of.Remarks ?? "",
    tracking: of.ClaimPaymentTracking ?? 0,
    more: {},
    was: {},
    ...more,
  };
};

/** The practice has totals spread over the procedures. */
export const isSpread = ({ ClaimProcs }: Data, lists: Lists): boolean =>
  lists.isOn("ClaimPayByTotalSplitsAuto") && !ClaimProcs.some((one) => one.Status === "CapClaim");

/**
 * A total over the procedures, as the Windows app does it: each gets what is missing to its estimate, in order; what is left fills them up to
 * their fees; and what is left then goes to the first.
 */
export function spread(lines: readonly PayLine[], total: Cents, data: Data): readonly PayLine[] {
  const isOpen = (one: PayLine) => one.of.Status === "NotReceived" && isOfProcedure(one.of);
  const before = (one: PayLine) =>
    lines
      .filter(({ of }) => of.Status === "Supplemental" && of.LineNumber === one.of.LineNumber)
      .reduce((all, other) => all + other.insPay, 0);
  let left = total;
  const paid = new Map(lines.filter(isOpen).map((one) => [one.key, one.insPay]));
  const fill = (limitOf: (one: PayLine) => Cents) => {
    for (const one of lines.filter(isOpen)) {
      const now = paid.get(one.key) ?? 0;
      const part = Math.min(left, Math.max(0, limitOf(one) - now - before(one)));
      paid.set(one.key, now + part);
      left -= part;
    }
  };
  fill(({ billed, insEst }) => Math.min(billed, insEst));
  fill(({ of }) => cents(data.Procedures.find((one) => one.ProcNum === of.ProcNum)?.ProcFee));
  const [first] = paid.keys();
  if (first !== undefined && left > 0) paid.set(first, (paid.get(first) ?? 0) + left);
  return lines.map((one) => ({ ...one, insPay: paid.get(one.key) ?? one.insPay }));
}

/** Whether its amounts can be put right here: of a procedure, entered, and on no check. */
export const canCorrect = (one: ClaimProc): boolean =>
  isOfProcedure(one) && (one.Status === "Received" || one.Status === "Supplemental") && !one.ClaimPaymentNum;

/** What a payment begins with. `chosen`: the rows that are selected; `total`: the amount of the check, where it is spread. */
export function beginPayment(
  mode: Mode,
  data: Data,
  lists: Lists,
  { chosen = [], total = 0 }: { chosen?: readonly ClaimProc[]; total?: Cents } = {},
): Begun {
  const { Claim, ClaimProcs, PaymentEntry } = data;
  const isPreAuth = Claim.ClaimType === "PreAuth";
  const isCapitation = mode === "ByProcedure" && Claim.ClaimType === "Cap";
  // A supplemental payment follows its row on the plan of that row; a correction leaves it as well.
  const keepsPlans = isPreAuth || isCapitation || mode === "Supplemental" || mode === "InPlace";
  const payPlans = keepsPlans ? [] : (PaymentEntry?.PayPlans ?? []);
  const PayPlanNum = payPlans.length === 1 ? (payPlans[0]?.PayPlanNum ?? 0) : 0;
  const begun = (lines: readonly PayLine[]): Begun => ({
    payment: { mode, isPreAuth, isCapitation, lines, payPlans, PayPlanNum, keepsPlans },
  });

  if (mode === "Supplemental") {
    if (chosen.length === 0)
      return {
        refusal:
          "This is only for additional payments on procedures already marked received. Please highlight procedures first.",
      };
    if (chosen.some((one) => one.Status !== "Received"))
      return { refusal: "All selected procedures must be status received." };
    if (!chosen.every(isOfProcedure))
      return {
        refusal:
          "Select the procedures that you want to enter a supplemental payment for. If you want to make a supplemental payment on a payment previously entered as total, click 'As Total' again.",
      };
    const nothing = { billed: 0, deduct: 0, insEst: 0, insEstBefore: 0, insPay: 0, writeOff: 0, remarks: "" };
    return begun(
      chosen.map((of) => line(of, data, { ...nothing, key: `supp-${of.ClaimProcNum}`, kind: "Supplemental" })),
    );
  }

  if (mode === "InPlace") {
    if (chosen.some((one) => one.ClaimPaymentNum))
      return {
        refusal: "This payment is on an insurance check. Take it off the check first, under Insurance Payments.",
      };
    if (chosen.some((one) => !canCorrect(one)))
      return { refusal: "Select only procedures whose payment was entered already." };
    const rows = chosen.length > 0 ? chosen : ClaimProcs.filter(canCorrect);
    return rows.length > 0
      ? begun(rows.map((one) => line(one, data)))
      : { refusal: "No payment of a procedure is entered here that could be corrected." };
  }

  const open = ClaimProcs.filter((one) => one.Status === "NotReceived");
  if (mode === "ByTotal" && !isSpread(data, lists)) {
    const counted = open.filter((one) => isOfProcedure(one) && !one.IsOverpay).map(amountsOf);
    const sum = (name: "deduct" | "insEst") => counted.reduce((all, one) => all + one[name], 0);
    const amounts = { billed: 0, deduct: sum("deduct"), insPay: sum("insEst"), insEst: 0, insEstBefore: 0 };
    return begun([line({}, data, { ...amounts, key: "total", kind: "Total" })]);
  }
  if (mode === "ByTotal") {
    if (total < 0) return { refusal: "Please enter a value greater than or equal to 0." };
    const lines = ClaimProcs.filter((one) => one.Status === "NotReceived" || one.Status === "Supplemental");
    if (lines.length === 0) return { refusal: "There are no procedures to be paid on this claim." };
    return begun(
      spread(
        lines.map((one) => line(one, data)),
        total,
        data,
      ),
    );
  }

  const usable = (rows: readonly ClaimProc[]) => rows.filter((one) => !one.IsOverpay);
  const unpaid = ClaimProcs.filter((one) => !one.ClaimPaymentNum);
  const rows = [chosen, open.filter(isOfProcedure), unpaid.filter(isOfProcedure)].find((one) => one.length > 0) ?? [];
  const lines = usable(rows);
  if (lines.length === 0) return { refusal: "All procedures in the list have already been paid." };
  if (!lines.every(isOfProcedure)) return { refusal: "You can only select procedures." };
  if (lines.some((one) => one.ClaimPaymentNum))
    return { refusal: "Procedures that are attached to checks cannot be included." };
  const done: readonly ClaimProc["Status"][] = ["Received", "Supplemental", "CapComplete"];
  if (lines.some((one) => done.includes(one.Status)))
    return { refusal: "Procedures that are already received cannot be included." };
  // What is expected stands there already, to be confirmed or changed.
  const isPaid = !isPreAuth && !isCapitation;
  return begun(lines.map((one) => line(one, data, isPaid ? { insPay: cents(one.InsPayEst) } : {})));
}

/** Typed into one row. */
export const changeLine = (
  payment: Payment,
  key: string,
  change: Partial<Pick<PayLine, "deduct" | "allowed" | "insEst" | "insPay" | "writeOff" | "remarks" | "tracking">>,
): Payment => ({
  ...payment,
  lines: payment.lines.map((one) => (one.key === key ? { ...one, ...change } : one)),
});

/** Deductible: that of all rows goes to one, and the payments follow it. Nothing when there is none. */
export function moveDeductible(payment: Payment, key: string): Payment | undefined {
  const all = payment.lines.reduce((sum, { deduct }) => sum + Math.max(0, deduct), 0);
  if (all === 0) return undefined;
  return {
    ...payment,
    lines: payment.lines.map((one) => {
      const taken = Math.max(0, one.deduct) - (one.key === key ? all : 0);
      return {
        ...one,
        deduct: one.deduct - taken,
        insEst: one.insEst + taken,
        insPay: one.insPay + taken,
      };
    }),
  };
}

/** Write Off Unpaid: what is left of each fee. With a `key` of that row alone. */
export const writeOffUnpaid = (payment: Payment, key?: string): Payment => ({
  ...payment,
  lines: payment.lines.map((one) =>
    key === undefined || one.key === key ? { ...one, writeOff: one.fee - one.deduct - one.insPay } : one,
  ),
});

const statusOf = ({ kind, of, more }: PayLine): ClaimProc["Status"] =>
  more.Status ?? (kind === "Supplemental" ? "Supplemental" : of.Status);
/** Pat Resp of a row, with what is typed. */
export const patientOf = (one: PayLine): Cents => patientPart({ Status: statusOf(one) }, one.fee, one);

/** Sums of what is typed. */
export function paymentTotals({ lines }: Payment): Totals {
  return totalsOf(lines.map((one) => ({ ...one, of: { ...one.of, Status: statusOf(one) } })));
}

/**
 * Compare with the EOB: what was expected of insurance and of the patient for these procedures, and what it is with this payment. Nothing for
 * a supplemental payment, as nothing was expected, and for a correction.
 */
export function compare(data: Data, { mode, lines }: Payment) {
  if (mode === "Supplemental" || mode === "InPlace") return undefined;
  const isTotal = lines.some(({ kind }) => kind === "Total");
  const rows = (isTotal ? data.ClaimProcs : lines.map(({ of }) => of))
    .filter((one) => one.Status === "NotReceived" && !one.IsOverpay)
    .map((of) => line(of, data));
  const sum = (of: readonly PayLine[], name: "fee" | "insEst" | "insPay" | "writeOff") =>
    of.reduce((all, one) => all + one[name], 0);
  const [fees, expected, entered] = [sum(rows, "fee"), sum(rows, "insEst"), sum(lines, "insPay")];
  const before = sum(rows, "writeOff");
  // A total stands beside the procedures, which keep their write-offs.
  const writeOff = sum(lines, "writeOff") + (isTotal ? before : 0);
  return {
    expected,
    entered,
    difference: entered - expected,
    patientExpected: fees - expected - before,
    patientAfter: fees - entered - writeOff,
  };
}

/** What has to be put right first. The other rules are the API's, which says them in the same words. */
export function paymentFault({ lines, payPlans, PayPlanNum }: Payment, hasChosenPlan = false): string | undefined {
  if (lines.some((one) => one.writeOff < 0 && statusOf(one) !== "Supplemental"))
    return "Only supplemental payments can have a negative write-off.";
  if (payPlans.length > 1 && !PayPlanNum && !hasChosenPlan)
    return "Choose the insurance payment plan that is paid, or that it is none.";
  return undefined;
}

/** After By Procedure: the rows that are still open. The program asks whether they are received as well. */
export const stillOpen = ({ ClaimProcs }: Data, { Mode, Procedures = [] }: Entry): readonly ClaimProc[] => {
  const done = new Set(Procedures.map(({ ClaimProcNum }) => ClaimProcNum));
  const isOpen = (one: ClaimProc) => one.Status === "NotReceived" && !one.IsOverpay && !done.has(one.ClaimProcNum ?? 0);
  return Mode === "ByProcedure" ? ClaimProcs.filter(isOpen) : [];
};

/** A correction sends only the rows in which something is different. */
const isDifferent = (one: PayLine): boolean => {
  const before = amountsOf(one.of);
  const names = ["deduct", "allowed", "insEst", "insPay", "writeOff"] as const;
  return (
    names.some((name) => one[name] !== before[name]) ||
    one.remarks !== (one.of.Remarks ?? "") ||
    one.tracking !== (one.of.ClaimPaymentTracking ?? 0)
  );
};

/** What a row becomes, as the window sets it. It is sent with every row: of a total that is spread, this is what receives the procedures. */
function statusAfter({ mode, isPreAuth, isCapitation }: Payment, { kind, of, more }: PayLine): EntryRow["Status"] {
  // The only one that can be chosen: a capitation plan's total is also a capitation claim.
  if (kind === "Total") return more.Status ?? "Received";
  if (kind === "Supplemental") return "Supplemental";
  if (isPreAuth) return "Preauth";
  // By the claim and not by the row: the API refuses the whole payment otherwise. On a capitation claim a row stays what it is; a payment has
  // no word for "not received", so that one goes without.
  if (mode === "ByProcedure") return !isCapitation ? "Received" : of.Status === "CapClaim" ? "CapClaim" : undefined;
  if (of.Status === "Supplemental" || of.Status === "CapClaim") return of.Status;
  return of.Status === "NotReceived" || of.Status === "Received" ? "Received" : undefined;
}

// ---- Edit Claim Procedure on a row ------------------------------------------------------------------------------------------------------

const none = -1;
/** The row as it stands here, as that form takes it. `day`: that of the payment. */
export function toEdit(payment: Payment, one: PayLine, day: Day): Given {
  const { of, kind } = one;
  const Status = statusAfter(payment, one) ?? of.Status;
  return {
    // A further payment begins with what the row has that it follows.
    ...(kind === "Supplemental" && of),
    ClaimProcNum: kind === "stored" ? (of.ClaimProcNum ?? 0) : 0,
    ProcNum: of.ProcNum ?? 0,
    PayPlanNum: payment.keepsPlans ? (of.PayPlanNum ?? 0) : payment.PayPlanNum,
    FeeBilled: toDollars(one.billed),
    DateCP: day,
    DateEntry: day,
    ...(one.more as Partial<Pick<ClaimProc, keyof Beside>>),
    ...(Status && { Status }),
    DedApplied: toDollars(one.deduct),
    AllowedOverride: one.allowed === null ? none : toDollars(one.allowed),
    InsPayEst: toDollars(one.insEst),
    InsPayAmt: toDollars(one.insPay),
    WriteOff: toDollars(one.writeOff),
    Remarks: one.remarks,
    ClaimPaymentTracking: one.tracking || null,
  };
}

/** What came back stands in the row. */
export function edited(one: PayLine, changes: RowChanges, before: RowChanges): PayLine {
  const has = (name: string) => name in changes;
  const only = (of: RowChanges) =>
    Object.fromEntries(beside.filter((name) => has(name)).map((name) => [name, of[name]])) as Beside;
  const amount = (name: "DedApplied" | "InsPayEst" | "InsPayAmt" | "WriteOff", now: Cents) =>
    has(name) ? cents(changes[name]) : now;
  const { AllowedOverride } = changes;
  return {
    ...one,
    billed: has("FeeBilled") ? cents(changes.FeeBilled) : one.billed,
    deduct: amount("DedApplied", one.deduct),
    allowed: AllowedOverride === undefined ? one.allowed : AllowedOverride === none ? null : cents(AllowedOverride),
    insEst: amount("InsPayEst", one.insEst),
    insPay: amount("InsPayAmt", one.insPay),
    writeOff: amount("WriteOff", one.writeOff),
    remarks: changes.Remarks ?? one.remarks,
    tracking: has("ClaimPaymentTracking") ? (changes.ClaimPaymentTracking ?? 0) : one.tracking,
    more: { ...one.more, ...only(changes) },
    was: { ...only(before), ...one.was },
  };
}

/** What is sent beside the amounts: nothing that was changed back. The plan goes as it was chosen, as that of the payment can be another since. */
function besideOf({ more, was }: PayLine): Beside {
  const { Status: _, PayPlanNum, ...others } = more;
  const changed = Object.entries(others).filter(([name, value]) => value !== was[name as keyof Beside]);
  return { ...Object.fromEntries(changed), ...(PayPlanNum !== undefined && { PayPlanNum: PayPlanNum ?? 0 }) };
}

/** What is sent. `DateCP`: the day of the payment, for a total; for the others it is today. */
export function paymentBody(payment: Payment, DateCP?: Day): Entry {
  const { mode, isPreAuth, lines, PayPlanNum, keepsPlans } = payment;
  const isCorrection = mode === "InPlace";
  const Procedures = lines
    .filter((one) => !isCorrection || isDifferent(one))
    .map((one): EntryRow => {
      const { of, kind } = one;
      const isNew = kind !== "stored";
      const Status = statusAfter(payment, one);
      const before = amountsOf(of);
      // The amounts are the payment itself. Of a correction only those that were put right.
      const sends = (name: "insPay" | "writeOff" | "deduct") => !isCorrection || one[name] !== before[name];
      const follows = kind === "Supplemental" ? { FromClaimProcNum: of.ClaimProcNum ?? 0 } : {};
      return {
        ClaimProcNum: isNew ? 0 : (of.ClaimProcNum ?? 0),
        ...(isNew && { RowKey: one.key, NewRow: kind, ...follows }),
        ...(Status && { Status }),
        ...((isPreAuth || one.insEst !== one.insEstBefore) && { InsPayEst: toDollars(one.insEst) }),
        ...(sends("insPay") && { InsPayAmt: toDollars(one.insPay) }),
        ...(sends("writeOff") && { WriteOff: toDollars(one.writeOff) }),
        ...(sends("deduct") && { DedApplied: toDollars(one.deduct) }),
        // Beside them only what was changed.
        ...((isNew || one.allowed !== before.allowed) && {
          AllowedOverride: one.allowed === null ? -1 : toDollars(one.allowed),
        }),
        ...((isNew || one.remarks !== (of.Remarks ?? "")) && { Remarks: one.remarks }),
        ...(!keepsPlans && { PayPlanNum }),
        ...((isNew || one.tracking !== (of.ClaimPaymentTracking ?? 0)) && { ClaimPaymentTracking: one.tracking }),
        ...besideOf(one),
        ...(of.SecDateTEdit && { SecDateTEdit: of.SecDateTEdit }),
      };
    });
  const [total] = lines;
  // The total was deleted: the procedures are received without a payment.
  if (mode === "ByTotal" && !total) return { Mode: mode, InsPayAmt: 0, WriteOff: 0, DedApplied: 0, Procedures: [] };
  const isTotal = mode === "ByTotal" && total?.kind === "Total";
  return {
    Mode: mode,
    ...(isTotal && {
      InsPayAmt: toDollars(total.insPay),
      WriteOff: toDollars(total.writeOff),
      DedApplied: toDollars(total.deduct),
      ...(DateCP && { DateCP }),
    }),
    Procedures,
  };
}
