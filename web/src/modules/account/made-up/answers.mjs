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
  "InsWriteOffEdit",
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
  "/patients/950/income-transfer",
];

/** One step: presses what has these words, in the page, a panel or an open menu, and is true once it was there. */
const press = (words) => `(() => {
  const found = [...document.querySelectorAll("main button, [data-panel] button, [role=menuitem]")]
    .find((one) => one.textContent.trim().startsWith(${JSON.stringify(words)}) && one.offsetParent);
  found?.click();
  return Boolean(found);
})()`;
const panel = (what) => `document.querySelector("[data-panel] ${what}") !== null`;
export const opened = [
  { name: "Account: Edit Claim", address: "/claims/3102", steps: [press("Edit"), panel("select")] },
  { name: "Account: a claim on paper", address: "/claims/3102", steps: [press("Print"), panel("iframe")] },
  { name: "Account: Add Status", address: "/claims/3102", steps: [press("Add"), panel("textarea")] },
  {
    name: "Account: Add Adjustment",
    address: "/patients/912/account",
    steps: [press("More actions"), press("Adjustment"), panel("input")],
  },
  { name: "Account: Statement", address: "/patients/912/account", steps: [press("Statement"), panel("button")] },
  {
    name: "Account: Create New Claim",
    address: "/patients/912/account",
    steps: [press("More for New Claim"), press("Other"), panel("select")],
  },
  {
    name: "Account: Finalize Payment",
    address: "/claims/3102?enter=payment",
    steps: [press("Save Payment"), panel("input")],
  },
  {
    name: "Account: what a transfer moves",
    address: "/patients/950/income-transfer",
    steps: [press("Transfer"), `document.querySelector("dialog[open], [role=dialog], [role=alertdialog]") !== null`],
  },
];

export const begin = ({ patients, change }) => patterns(accountAnswers(patients, refuse, change));
