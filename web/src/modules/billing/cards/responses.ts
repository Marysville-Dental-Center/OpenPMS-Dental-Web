// SPDX-License-Identifier: AGPL-3.0-or-later
// Online payments and CareCredit in words.
import type { Schemas } from "../../../api/types";

export type OnlinePayment = Schemas["OnlinePayment"];
export type Source = Schemas["CreditCardSource"];
export type Response = Schemas["SystemCareCreditResponseRow"];

export const nameOfPatient = (name: { LName: string; FName: string; MiddleI: string } | null): string =>
  name ? [name.LName, [name.FName, name.MiddleI].filter(Boolean).join(" ")].filter(Boolean).join(", ") : "";

export const statusText: Record<OnlinePayment["ProcessStatus"], string> = {
  OfficeProcessed: "Office Processed",
  OnlineProcessed: "Online Processed",
  OnlinePending: "Online Pending",
};
/** All ways by which a patient can pay online. */
export const sources: readonly { value: Source; text: string }[] = [
  { value: "XWeb", text: "XWeb" },
  { value: "XWebPortalLogin", text: "XWeb, portal" },
  { value: "XWebPaymentPortal", text: "XWeb, payment page" },
  { value: "XWebPaymentPortalGuest", text: "XWeb, payment page as a guest" },
  { value: "EdgeExpressCNP", text: "EdgeExpress" },
  { value: "EdgeExpressPaymentPortal", text: "EdgeExpress, payment page" },
  { value: "EdgeExpressPaymentPortalGuest", text: "EdgeExpress, payment page as a guest" },
  { value: "PayConnectPortal", text: "PayConnect, portal" },
  { value: "PayConnectPortalLogin", text: "PayConnect, portal signed in" },
  { value: "PayConnectPaymentPortal", text: "PayConnect, payment page" },
  { value: "PayConnectPaymentPortalGuest", text: "PayConnect, payment page as a guest" },
  { value: "PaySimplePaymentPortal", text: "PaySimple, payment page" },
  { value: "PaySimplePaymentPortalGuest", text: "PaySimple, payment page as a guest" },
  { value: "PaySimplePaymentPortalACH", text: "PaySimple, payment page by bank" },
  { value: "MeetInTheCloudPaymentPortal", text: "MeetInTheCloud, payment page" },
  { value: "MeetInTheCloudPaymentPortalGuest", text: "MeetInTheCloud, payment page as a guest" },
  { value: "CareCredit", text: "CareCredit" },
];

// ---- CareCredit ---------------------------------------------------------------------------------------------------------------------

export type Part = "Approved" | "BatchScreens" | "BatchErrors";
export const parts: readonly { value: Part; text: string }[] = [
  { value: "Approved", text: "Transactions" },
  { value: "BatchScreens", text: "QuickScreen Batch" },
  { value: "BatchErrors", text: "Errors" },
];
/** The states that the batch gives. */
export const batchStates = [
  "Created",
  "Pending",
  "AccountFound",
  "PreApproved",
  "Declined",
  "ExpiredBatch",
  "AccountNotFoundQS",
].map((value) => ({ value, text: stateText(value) }));
/** "ExpiredBatch" as words. */
export function stateText(state: string): string {
  return state.replace(/(?<=[a-z])(?=[A-Z])/g, " ");
}

export const expired = (rows: readonly Response[]): number[] =>
  rows
    .filter(({ ProcessingStatus }) => ProcessingStatus === "ExpiredBatch")
    .map(({ CareCreditWebResponseNum }) => CareCreditWebResponseNum);
export const toAcknowledge = (rows: readonly Response[]): number[] =>
  rows
    .filter(({ ProcessingStatus }) => ProcessingStatus !== "ErrorAcknowledged")
    .map(({ CareCreditWebResponseNum }) => CareCreditWebResponseNum);
export function acknowledgedText({ SkippedMerchantClosed = 0 }: Schemas["SystemCareCreditResponseChanges"]): string {
  const closed = SkippedMerchantClosed
    ? ` ${SkippedMerchantClosed} transactions not allowed to retry due to merchant closed.`
    : "";
  return `Errors acknowledged.${closed}`;
}
