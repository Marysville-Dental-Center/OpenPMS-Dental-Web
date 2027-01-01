// SPDX-License-Identifier: AGPL-3.0-or-later
// What the description of each kind of entry says (docs/pages/account.md, 1.4). The facts and the amounts are the API's; here they get words.
import type { Schemas } from "../../api/types";
import { areaShown, rangeShown } from "../../app/teeth";
import type { Lists } from "./lists";
import { cents, currency, date, dollars, lines, type People, plain, shortName } from "./words";

export type Entry = Schemas["AccountEntry"];
type Of<Kind extends "Procedure" | "Adjustment" | "Payment" | "Claim" | "InsPayment" | "PayPlan" | "Statement"> =
  NonNullable<Entry[Kind]>;

/** What the words need beside the entry. */
export interface Told {
  lists: Lists;
  people: People;
  /** What was paid on it is shown. */
  hasBreakdown: boolean;
  /** The procedures in the list. */
  ProcNums: ReadonlySet<number>;
}

/** What stands before a procedure's name: "MOD", "UL-", "S2-", "U-", by what its code is for. */
export function placeBefore(
  {
    Surf = "",
    ToothNum = "",
    IsLingualClassV = false,
  }: { Surf?: string; ToothNum?: string; IsLingualClassV?: boolean },
  area: string | undefined,
  ways: Parameters<typeof areaShown>[2],
): string {
  if (!Surf || !area || !["Quad", "Arch", "Sextant", "Surf"].includes(area)) return "";
  const shown = areaShown({ Surf, ToothNum, IsLingualClassV }, area, ways);
  return area === "Surf" ? shown : area === "Sextant" ? `S${shown}-` : `${shown}-`;
}

/** The name of a procedure with its place: "UL- Made-up crown". */
export function procedureName(
  procedure: { CodeNum: number | null; Surf?: string; ToothNum?: string; IsLingualClassV?: boolean },
  lists: Lists,
): string {
  const code = lists.code(procedure.CodeNum);
  return [placeBefore(procedure, code?.TreatArea, lists), code?.LaymanTerm || code?.Descript].filter(Boolean).join(" ");
}

function breakdownLine(of: NonNullable<Of<"Procedure">["Breakdown"]>, lists: Lists): string {
  const parts: readonly (string | false)[] = [
    of.PatPaid > 0 && `Pat Paid: ${dollars(of.PatPaid)}`,
    cents(of.Adjustments) !== 0 && `Adj: ${dollars(of.Adjustments)}`,
    (of.InsPaid > 0 || of.WriteOff > 0) && `Ins Paid: ${dollars(of.InsPaid)}`,
    of.WriteOff > 0 && `${lists.writeOff}: ${dollars(of.WriteOff)}`,
    of.InsEst > 0 && `Ins Est: ${dollars(of.InsEst)}`,
    of.PatPortion > 0 && !of.IsCapitation && `Pat Port: ${dollars(of.PatPortion)}`,
  ];
  return parts.filter(Boolean).join(", ");
}

function procedureWords(of: Of<"Procedure">, { lists, hasBreakdown, ProcNums }: Told): string {
  const first = [
    of.ProcNumLab && ProcNums.has(of.ProcNumLab) && "^ ^",
    procedureName(of, lists),
    of.IsMedical && "(medical)",
    of.ToothRange && `#${rangeShown(of.ToothRange, lists.numbering)}`,
    of.NoBillIns && "(No Bill Ins)",
    of.IsInProcess ? "(In Process)" : of.IsUnsent && "(unsent)",
  ];
  return lines(
    first.filter(Boolean).join(" "),
    hasBreakdown && of.Breakdown && breakdownLine(of.Breakdown, lists),
    of.BillingNote,
  );
}

function adjustmentWords(of: Of<"Adjustment">, { ProcNums = [] }: Entry, { lists, hasBreakdown }: Told): string {
  // What was paid on it stands at its procedure, when it has one.
  const showsPaid = hasBreakdown && ProcNums.length === 0 && cents(of.PatPaid) !== 0;
  return lines(lists.defName(of.AdjType), showsPaid && `Pat Paid: ${dollars(of.PatPaid)}`, of.AdjNote);
}

function paymentWords(of: Of<"Payment">, { PatNum, Credit }: Entry, { lists, people }: Told): string {
  const payer = of.PatNum === PatNum ? "" : shortName(people.get(of.PatNum));
  const first = of.PayType && [
    lists.defName(of.PayType),
    of.CheckNum && `#${of.CheckNum}`,
    dollars(of.PayAmt),
    payer && `(Paid by ${payer})`,
    cents(of.PayAmt) !== cents(Credit) && (of.IsToOtherFamily ? "(split to another family)" : "(split)"),
    of.UnearnedType && `- ${lists.defName(of.UnearnedType)}`,
  ];
  const text = lines(
    first ? first.filter(Boolean).join(" ") : "",
    of.PayNote,
    lists.isOn("AccountShowPaymentNums") && `Payment Number: ${of.PayNum}`,
  );
  return [text, of.PayPlanNum && !of.IsToOtherFamily && "(Attached to payment plan)"].filter(Boolean).join(" ");
}

const claimKinds: Readonly<Record<string, string>> = { P: "Pri ", S: "Sec ", Cap: "Cap " };
const claimStates: Readonly<Record<string, string>> = {
  U: "Unsent",
  H: "Hold Until Prior Received",
  W: "Waiting to Send",
  S: "Sent",
  I: "Hold for In Process",
};

/** How far the claim is: its status, or what became of sending it. */
export function claimState({ ClaimStatus, DateReceived, Delivery }: Of<"Claim">): string {
  if (ClaimStatus === "R") return `Received ${date(DateReceived) || "(no date)"}`;
  const usual = claimStates[ClaimStatus] ?? "";
  if (!Delivery) return usual;
  const { State, ConfirmationNumber, IsLookedFor, IsRetried, MayBeWithPayer } = Delivery;
  if (ClaimStatus === "S" && State === "Confirmed")
    return ConfirmationNumber ? `Delivered (payer's claim number ${ConfirmationNumber})` : "Delivered";
  if (State !== "Failed") return usual;
  if (ClaimStatus === "S") {
    if (IsLookedFor) return "May be with the payer: don't send it again";
    if (IsRetried) return "Failed: tried again automatically";
    return MayBeWithPayer ? "Failed: check with the payer before resending" : "Failed";
  }
  if (ClaimStatus !== "W" || IsRetried) return usual;
  if (IsLookedFor) return "Waiting to Send (may be with the payer: don't send it)";
  return MayBeWithPayer ? "Waiting to Send (check with the payer first)" : "Waiting to Send (last try failed)";
}

/** What the color beside that says: done, on its way, waiting, or in need of somebody. */
export function claimTone({ ClaimStatus, Delivery }: Of<"Claim">): "good" | "accent" | "attention" | "danger" {
  if (ClaimStatus === "R") return "good";
  const isTried = ClaimStatus === "S" || ClaimStatus === "W";
  if (isTried && Delivery?.State === "Failed")
    return Delivery.IsLookedFor || Delivery.IsRetried ? "attention" : "danger";
  return ClaimStatus === "S" ? "accent" : "attention";
}

function claimWords(of: Of<"Claim">, { lists }: Told): string {
  const isCapitation = of.ClaimType === "Cap";
  const isOpen = of.ClaimStatus === "W" || of.ClaimStatus === "S";
  const hasEstimate = isOpen && !isCapitation && !lists.isOn("BalancesDontSubtractIns");
  const [estimate, paid] = [cents(of.InsPayEst), cents(of.InsPayAmt)];
  const pending =
    paid !== 0 && estimate >= paid
      ? `Remaining Est. Payment Pending: ${currency(estimate - paid)}`
      : `Estimated Payment Pending: ${currency(estimate)}`;
  return lines(
    `${claimKinds[of.ClaimType] ?? ""}Claim ${dollars(of.ClaimFee)} ${lists.carrier(of.CarrierNum)}`.trim(),
    claimState(of),
    lists.isOn("AccountShowPaymentNums") && `Claim Number: ${of.ClaimNum}`,
    cents(of.LabFees) > 0 && `Lab Fees ${dollars(of.LabFees)}`,
    hasEstimate && pending,
    !isCapitation && (paid !== 0 ? `Payment: ${currency(paid)}` : of.ClaimStatus === "R" && "NO PAYMENT"),
    cents(of.WriteOff) !== 0 && `${lists.writeOff}: ${dollars(of.WriteOff)}`,
    cents(of.DedApplied) !== 0 && `Deductible Applied: ${dollars(of.DedApplied)}`,
    hasEstimate && `Est. Patient Portion: ${dollars(of.PatPortion)}`,
    of.ReasonUnderPaid,
  );
}

function insPaymentWords(of: Of<"InsPayment">, { lists }: Told): string {
  const open = of.IsNotFinalized && "PAYMENT NEEDS TO BE FINALIZED";
  if (of.Overpaid !== undefined) {
    const over = cents(of.Overpaid);
    return lines(`Insurance ${over < 0 ? "Overpayment" : "Underpayment"}: ${plain(over)}`, open);
  }
  const hasWriteOff = cents(of.WriteOff) !== 0;
  return lines(
    `Insurance Payment for Claim ${date(of.ProcDate)}`.trim(),
    Boolean(of.PayPlanNum) && "(Payments Tracked in Payment Plan)",
    (Boolean(of.PayPlanNum) || hasWriteOff) && `Payment: ${dollars(of.InsPayAmt)}`,
    hasWriteOff && `${lists.writeOff}: ${dollars(of.WriteOff)}`,
    open,
  );
}

function payPlanWords(of: Of<"PayPlan">, isWhole: boolean, { lists }: Told): string {
  if (of.CarrierNum) return `Expected payments from ${lists.carrier(of.CarrierNum)}`;
  return isWhole ? "Payment Plan" : lines(of.Note);
}

function statementWords(of: Of<"Statement">): string {
  const name = of.IsInvoice ? `Invoice #${of.StatementNum}` : "Statement";
  return `${name}-${of.Mode_}${of.IsSent ? "" : " (unsent)"}`;
}

export function description(entry: Entry, told: Told): string {
  const { Procedure, Adjustment, Payment, Claim, InsPayment, PayPlan, Statement } = entry;
  if (Procedure) return procedureWords(Procedure, told);
  if (Adjustment) return adjustmentWords(Adjustment, entry, told);
  if (Payment) return paymentWords(Payment, entry, told);
  if (Claim) return claimWords(Claim, told);
  if (InsPayment) return insPaymentWords(InsPayment, told);
  if (PayPlan) return payPlanWords(PayPlan, entry.Type === "PayPlan", told);
  return Statement ? statementWords(Statement) : "";
}
