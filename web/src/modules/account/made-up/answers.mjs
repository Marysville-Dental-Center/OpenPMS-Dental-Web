// SPDX-License-Identifier: AGPL-3.0-or-later
// Account for the made-up web server (dev/world.mjs).
import { patterns, refuse } from "../../../../dev/world.mjs";
import { accountAnswers, lists } from "./account.mjs";

export { lists };
export const features = [
  ["/creditcards", "RemovedAtProcessor"],
  ["/creditcards", "ChangedAtProcessor"],
  ["/cardtransactions", "CardCallsByServer"],
  ["/cardtransactions", "CardCallsByServer.PayConnect"],
  ["/cardtransactions", "CardCallsByServer.EdgeExpressCNP"],
  ["/cardtransactions", "CardWaitsByServer"],
  ["/cardtransactions", "SignedByServer"],
  ["/payplans", "PayPlanReckoning"],
];
export const rights = [
  "AccountModule",
  "AccountProcsQuickAdd",
  "ClaimView",
  "AdjustmentCreate",
  "AdjustmentEdit",
  "ProcCompleteAddAdj",
  "ClaimSentEdit",
  "ClaimProcReceivedEdit",
  "InsPayEdit",
  "UpdateCustomTracking",
  "InsWriteOffEdit",
  "PaymentCreate",
  "PaymentEdit",
  "PayPlanEdit",
  "ProcComplCreate",
];
export const looks = [
  "/patients/912/account?from=2026-11-01",
  "/patients/914/account",
  "/patients/916/account",
  "/patients/917/account",
  "/patients/950/account",
  "/patients/950/account?super=1",
  "/claims/2104",
  "/claims/3101",
  "/claims/3102",
  "/claims/3102?enter=payment",
  "/payments/new?patient=912",
  "/payments/new?patient=950&allocate=1",
  "/payments/2201",
  "/payment-plans/new?patient=912",
  "/payment-plans/3501",
  "/payment-plans/2505",
  "/payment-plans/3502",
  "/patients/950/income-transfer",
  "/patients/912/cards",
  "/patients/950/ortho-case",
  "/patients/950/ortho-case?case=2901",
];

/** One step: presses what has these words, in the page, a panel or an open menu, and is true once it was there. */
const press = (words) => `(() => {
  const found = [...document.querySelectorAll("main button, [data-panel] button, [role=menuitem]")]
    .find((one) => one.textContent.trim().startsWith(${JSON.stringify(words)}) && one.offsetParent);
  found?.click();
  return Boolean(found);
})()`;
/** One step: types into a field and leaves it. */
const type = (field, words) => `(() => {
  const found = document.querySelector(${JSON.stringify(field)});
  if (!found) return false;
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(found, ${JSON.stringify(words)});
  found.dispatchEvent(new Event("input", { bubbles: true }));
  found.dispatchEvent(new FocusEvent("focusout", { bubbles: true }));
  return true;
})()`;
/** One step: a double click on the first line of a list. */
const open = (list) => `(() => {
  const row = document.querySelector('[aria-label=${JSON.stringify(list)}] [data-row]');
  row?.dispatchEvent(new MouseEvent("dblclick", { bubbles: true }));
  return Boolean(row);
})()`;
/** Nothing moves any more: a panel slides in. */
const still = "document.getAnimations().length === 0";
const panel = (what) => `document.querySelector("[data-panel] ${what}") !== null`;
export const opened = [
  { name: "Account: Edit Claim", address: "/claims/3102", steps: [press("Edit"), panel("select"), still] },
  { name: "Account: a claim on paper", address: "/claims/3102", steps: [press("Print"), panel("iframe"), still] },
  {
    name: "Account: Claim Attachments",
    address: "/claims/3102",
    steps: [press("Attachments"), panel("button"), still],
  },
  {
    name: "Account: Ins Overpaid",
    address: "/claims/3101",
    steps: [press("More actions"), press("Ins Overpaid"), panel("input"), still],
  },
  {
    name: "Account: Total Payment",
    address: "/claims/2101",
    steps: [press("More actions"), press("Total Payment of"), panel("input"), still],
  },
  { name: "Account: Add Status", address: "/claims/3102", steps: [press("Add"), panel("textarea"), still] },
  {
    name: "Account: Add Adjustment",
    address: "/patients/912/account",
    steps: [press("More actions"), press("Adjustment"), panel("input"), still],
  },
  { name: "Account: Statement", address: "/patients/912/account", steps: [press("Statement"), panel("button"), still] },
  {
    name: "Account: Quick Procs",
    address: "/patients/912/account",
    steps: [press("More actions"), press("Quick Procs"), panel("input"), still],
  },
  {
    name: "Account: a new Installment Plan",
    address: "/patients/912/account",
    steps: [press("More actions"), press("Installment Plan"), panel("textarea"), still],
  },
  {
    name: "Account: Edit Repeat Charge",
    address: "/patients/950/account",
    steps: [open("Repeat Charges"), panel("input"), still],
  },
  { name: "Account: Credit Card Edit", address: "/patients/912/cards", steps: [press("Edit"), panel("input"), still] },
  {
    name: "Account: a card that is charged",
    address: "/payments/new?patient=912",
    steps: [type("[data-amount] input", "85"), press("Charge card"), panel("[type=radio]"), still],
  },
  {
    name: "Account: the credits of a plan with a fixed schedule",
    address: "/payment-plans/2505",
    steps: [
      `(() => {
        const found = document.querySelector("table[aria-label='Tx Credits'] tbody button");
        found?.scrollIntoView({ block: "center" });
        return Boolean(found);
      })()`,
      still,
    ],
  },
  {
    name: "Account: a plan with a fixed schedule, made smaller",
    address: "/payment-plans/2505",
    steps: [press("More actions"), press("Negative Adjustment"), panel("input"), still],
  },
  {
    name: "Account: a payment on a payment plan",
    address: "/payments/new?patient=914",
    steps: [
      type("[data-amount] input", "70"),
      `[...document.querySelectorAll("h2")].some((one) => one.textContent === "Payment plans with this payment") && document.body.textContent.includes("Due Now")`,
      still,
    ],
  },
  {
    name: "Account: more than a payment plan has charged",
    address: "/payments/new?patient=914",
    steps: [
      type("[data-amount] input", "50"),
      type("main table td input:not([type=checkbox])", "100"),
      type("[data-amount] input", "100"),
      press("Save"),
      `document.querySelector("dialog[open]") !== null`,
    ],
  },
  {
    name: "Account: a charge of a payment plan that is paid in part",
    address: "/payment-plans/3502",
    steps: [
      `(() => {
      const found = document.querySelectorAll("table[aria-label='Charges Due'] tbody button");
      found[2]?.click();
      return Boolean(found[2]);
    })()`,
      press("Delete Charge"),
      `document.querySelector("dialog[open]") !== null`,
    ],
  },
  {
    name: "Account: what a transfer moves",
    address: "/patients/950/income-transfer",
    steps: [press("Transfer"), `document.querySelector("dialog[open], [role=dialog], [role=alertdialog]") !== null`],
  },
];

export const begin = ({ patients, change }) => patterns(accountAnswers(patients, refuse, change));
