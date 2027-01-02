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

export const features = [
  ["/etrans835s/List", "EnteredShort"],
  ["/etranss", "TypedPayments"],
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
  "/insurance/eras?era=692",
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
  "/billing/charges?run=40",
  "/billing/charges?view=repeating",
  "/collections?view=sent",
  "/collections?view=history",
];

export function begin({ today }) {
  const answer = beginBilling(today);
  // The runs of statements have these numbers; all others are Workflow's.
  // And of the alerts only what the page of the charges asks for; the whole list is Manage's.
  const isOther = (path, { Kind } = {}) =>
    /^\/workflow\/runs\/(?!4[12]\/)/.test(path) || (path === "/workflow/alerts" && Kind !== "NeedsPerson");
  return ({ method, path, query, given }) => (isOther(path, given) ? undefined : answer(method, path, query, given));
}

/** One step: presses what has these words, in the page or in an open menu, and is true once it was there. */
const press = (words) => `(() => {
  const found = [...document.querySelectorAll("main button, [data-panel] button, [role=menuitem]")]
    .find((one) => one.textContent.trim().startsWith(${JSON.stringify(words)}) && one.offsetParent);
  found?.click();
  return Boolean(found);
})()`;
/** The menu of the row with these words. */
const menuOf = (words) => `(() => {
  const row = [...document.querySelectorAll("main [role=grid] [data-row]")]
    .find((one) => one.textContent.includes(${JSON.stringify(words)}));
  row?.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: 300, clientY: 300 }));
  return Boolean(row);
})()`;
/** Presses what begins with these words in the question. */
const reply = (words) => `(() => {
  const found = [...document.querySelectorAll("dialog button")]
    .find((one) => one.textContent.startsWith(${JSON.stringify(words)}));
  found?.click();
  return Boolean(found);
})()`;
/** The menu of the first row. */
const menu = `(() => {
  const row = document.querySelector("main [role=grid] [data-row]");
  row?.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: 300, clientY: 300 }));
  return Boolean(row);
})()`;
/** The pages are there, and Enter would print them. */
const paper = `document.querySelector("[data-panel] iframe") !== null && document.activeElement?.textContent.trim() === "Print"`;
/** One step: writes into the field with this label, or chooses there. */
const fill = (label, words) => `(() => {
  const found = [...document.querySelectorAll("[data-panel] :is(input, textarea, select)")]
    .find((one) => one.labels?.[0]?.textContent.startsWith(${JSON.stringify(label)}));
  const value = found?.options ? [...found.options].find((one) => one.text === ${JSON.stringify(words)})?.value : ${JSON.stringify(words)};
  if (!found || value === undefined) return false;
  Object.getOwnPropertyDescriptor(Object.getPrototypeOf(found), "value").set.call(found, value);
  found.dispatchEvent(new Event(found.options ? "change" : "input", { bubbles: true }));
  return true;
})()`;
/** These words stand somewhere on the page. */
const says = (words) => `document.body.textContent.includes(${JSON.stringify(words)})`;
/** Each amount of the payment stands in the panel without scrolling. */
const inView = `(() => {
  const panel = document.querySelector("[data-panel]").getBoundingClientRect();
  return [...document.querySelectorAll("[data-panel] [data-column]")]
    .every((one) => one.getBoundingClientRect().left >= panel.left && one.getBoundingClientRect().right <= panel.right);
})()`;
const eraPayment = [menuOf("Model, Carla"), press("Enter the payment"), says("EOB Totals"), inView];
const sameEra = [menuOf("Demo, Leo"), press("Enter the payment"), says("Same payment: add what is missing")];
export const opened = [
  { name: "ERA: the payment of a claim", address: "/insurance/eras?era=700", steps: eraPayment },
  {
    name: "ERA: a payment with its remarks",
    address: "/insurance/eras?era=700",
    steps: [...eraPayment, press("Columns"), press("Remarks"), press("Split Claim"), inView],
  },
  {
    name: "ERA: claims paid short",
    address: "/insurance/eras",
    steps: [
      `(() => {
        const found = [...document.querySelectorAll("main [type=radio]")].find((one) => one.labels[0]?.textContent.startsWith("Paid short"));
        found?.click();
        return Boolean(found);
      })()`,
      says("100.00 missing"),
    ],
  },
  { name: "ERA: which payment it is", address: "/insurance/eras?era=700", steps: sameEra },
  {
    name: "ERA: what is missing of a payment",
    address: "/insurance/eras?era=700",
    steps: [...sameEra, reply("Same payment"), says("There already: 50.00")],
  },
  {
    name: "Billing Defaults with a tag that has no end",
    address: "/billing/statements",
    steps: [
      press("More for Billing"),
      press("Defaults"),
      fill("Email type", "HTML"),
      fill("Plain Text/HTML", "<b>Made up"),
      press("Save"),
      says("is not valid HTML"),
    ],
  },
  {
    name: "A deposit slip on paper",
    address: "/deposits?deposit=30",
    steps: [press("More for this slip"), press("Print"), paper],
  },
  {
    name: "A statement on paper",
    address: "/billing/statements",
    steps: [menu, press("Preview and Print"), paper],
  },
  { name: "A claim on paper", address: "/insurance/claims", steps: [menu, press("Preview"), paper] },
  {
    name: "Billing Defaults",
    address: "/billing/statements",
    steps: [press("More for Billing"), press("Defaults"), `document.querySelector("[data-panel] textarea") !== null`],
  },
];
