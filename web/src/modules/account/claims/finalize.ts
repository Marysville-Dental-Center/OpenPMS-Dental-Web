// SPDX-License-Identifier: AGPL-3.0-or-later
// Finalize Payment: the check or transfer behind the amounts on a claim. The API makes it from what insurance paid; then somebody types what
// stands on the check.
import type { Operations, Schemas } from "../../../api/types";
import type { Lists as AppLists } from "../../../app/lists";
import type { Day } from "../../../ui/dates";
import type { Lists } from "../lists";
import { cents, date } from "../words";
import type { Data } from "./claim-rows";

type ClaimPayment = Schemas["ClaimPayment"];

/** Batch takes all that waits, of any claim. This Claim only its own. */
export const batchBody = (
  ClaimNum: number,
  { isThisClaimOnly }: { isThisClaimOnly: boolean },
): Operations["createClaimPaymentBatch"]["Body"] => ({
  FinalizeClaimNum: ClaimNum,
  ThisClaimOnly: isThisClaimOnly,
  Source: "EditClaim",
});

export type CheckFields = Pick<
  ClaimPayment,
  "CheckAmt" | "CheckNum" | "BankBranch" | "CheckDate" | "DateIssued" | "CarrierName" | "Note" | "PayType" | "PayGroup"
>;

/** What the practice wants filled in on an insurance payment, and nobody did. */
export const missingFields = (
  { RequiredFields }: Pick<AppLists<"RequiredFields">, "RequiredFields">,
  filled: Readonly<Record<string, unknown>>,
): readonly string[] =>
  RequiredFields.filter(
    (one) => one.FieldType === "InsPayEdit" && one.FieldName in filled && !filled[one.FieldName],
  ).map((one) => one.FieldName);

/** The first thing that has to be put right, in the order and the words of the Windows app. */
export function checkFault(
  { CheckDate, CarrierName, PayType }: Pick<CheckFields, "CheckDate" | "CarrierName" | "PayType">,
  lists: Lists,
  today: Day,
): string | undefined {
  if (!CheckDate) return "Please enter a date.";
  const mayBeLater = lists.isOn("AllowFutureInsPayments");
  if (CheckDate > today && !mayBeLater && !lists.isOn("FutureTransDatesAllowed"))
    return "Payment date cannot be in the future.";
  if (!CarrierName?.trim()) return "Please enter a carrier.";
  if (CheckDate > today && !mayBeLater) return "Insurance Payment Date must not be a future date.";
  return PayType ? undefined : "Payment type is required.";
}

/** The practice's deposits are made with the payment, but for a type that goes on none. */
export const makesDeposit = (PayType: number | null, lists: Lists): boolean =>
  lists.isOn("ShowAutoDeposit") && lists.find("Defs", "DefNum", PayType)?.ItemValue.trim().toLowerCase() !== "n";

/** Only what was changed; and that it is finished when its amount is that of the claims. */
export function checkBody(stored: ClaimPayment, fields: CheckFields, attached: number) {
  const entries = Object.entries(fields).filter(
    ([name, value]) => value !== undefined && (value || null) !== (stored[name as keyof ClaimPayment] || null),
  );
  const isWhole = cents(fields.CheckAmt ?? stored.CheckAmt) === cents(attached);
  return { ...Object.fromEntries(entries), ...(isWhole && stored.IsPartial && { IsPartial: false }) };
}

/** The payments of a claim, as they are listed on it. */
export const paymentRows = ({ Payments }: Data, lists: Lists) =>
  Payments.map((one) => ({
    key: one.ClaimPaymentNum,
    of: one,
    date: date(one.CheckDate),
    type: lists.defName(one.PayType),
    amount: cents(one.InsPayAmt),
    checkNum: one.CheckNum,
    bank: one.BankBranch,
    note: one.Note,
    isPartial: one.IsPartial,
  }));
