// SPDX-License-Identifier: AGPL-3.0-or-later
// Billing for the made-up web server (dev/world.mjs).
import { begin as beginBilling, lists } from "./billing.mjs";

export { lists };
export const rights = [
  "AccountModule",
  "ClaimSend",
  "ClaimView",
  "ClaimDelete",
  "InsPayCreate",
  "InsPayEdit",
  "DepositSlips",
  "Billing",
  "Setup",
  "RepeatChargeTool",
  "InsPlanEdit",
  "Accounting",
  "PaymentCreate",
];

export const without = {
  // So that one sees what Billing says to somebody who may not.
  "Dr. Example": ["ClaimSend", "ClaimView", "ClaimDelete", "InsPayCreate", "InsPayEdit", "DepositSlips", "Billing"],
};
export const looks = [
  "/insurance/claims",
  "/insurance/claims?view=history",
  "/insurance/held",
  "/insurance/messages/8010",
  "/insurance/eras",
  "/insurance/eras?era=700",
  "/insurance/payments",
  "/insurance/payments?payment=88",
  "/billing",
  "/billing/statements",
  "/billing/statements?view=options",
  "/deposits",
  "/deposits?deposit=30",
  "/collections",
  "/billing/card-transactions",
  "/billing/card-transactions?view=all",
  "/billing/card-transactions?view=online",
  "/billing/card-transactions?view=carecredit",
  "/billing/card-transactions?view=xcharge",
  "/insurance/ortho-claims",
  "/insurance/plan-import",
  "/billing/recurring-cards",
  "/billing/recurring-cards?view=history",
  "/billing/charges",
  "/billing/charges?view=late&run=40",
  "/billing/charges?view=repeating",
  "/collections?view=sent",
  "/collections?view=history",
];

export function begin({ today }) {
  const answer = beginBilling(today);
  // The runs of statements have these numbers; all others are Workflow's.
  const isOther = (path) => /^\/workflow\/runs\/(?!4[12]\/)/.test(path);
  return ({ method, path, query, given }) => (isOther(path) ? undefined : answer(method, path, query, given));
}
