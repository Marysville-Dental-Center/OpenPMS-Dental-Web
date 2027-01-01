// SPDX-License-Identifier: AGPL-3.0-or-later
// Account for the made-up web server (dev/world.mjs).
import { patterns, refuse } from "../../../../dev/world.mjs";
import { accountAnswers, lists } from "./account.mjs";

export { lists };
export const rights = [
  "AccountModule",
  "AccountProcsQuickAdd",
  "ClaimView",
  "AdjustmentCreate",
  "AdjustmentEdit",
  "ProcCompleteAddAdj",
  "ClaimSentEdit",
  "UpdateCustomTracking",
  "PaymentCreate",
  "PaymentEdit",
  "PayPlanEdit",
];
export const looks = [
  "/patients/912/account?from=2026-11-01",
  "/patients/914/account",
  "/patients/916/account",
  "/patients/917/account",
  "/patients/950/account",
  "/patients/950/account?super=1",
  "/claims/3101",
  "/claims/3102",
  "/claims/3102?enter=payment",
  "/payments/new?patient=912",
  "/payments/new?patient=950&allocate=1",
  "/payments/2201",
  "/payment-plans/new?patient=912",
  "/payment-plans/3501",
];

export const begin = ({ patients, change }) => patterns(accountAnswers(patients, refuse, change));
