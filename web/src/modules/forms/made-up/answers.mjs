// SPDX-License-Identifier: AGPL-3.0-or-later
// A patient's forms for the made-up web server (dev/world.mjs).
import { refuse, routes } from "../../../../dev/world.mjs";
import { moment } from "../../overview/made-up/overview.mjs";
import { eFormAnswers } from "./eforms.mjs";
import { fillingAnswers } from "./filling.mjs";
import { formsAnswers, lists, startNumbers } from "./forms.mjs";
import { importAnswers } from "./importing.mjs";

export { lists };
export const features = [
  ["/eforms", "UnfinishedForms"],
  ["/eforms", "SignatureStrokes", "ImportsByItself"],
];
export const rights = ["SheetEdit", "SheetDelete", "EFormEdit", "EFormDelete"];
/** The two that can be imported; a stored sheet in the kiosk's queue, a signed one, and a new one with a table of procedures. */
export const looks = [
  ...[912, 1204].map((number) => `/patients/${number}/forms`),
  ...["answers", "history"].map((which) => `/patients/912/forms?Import=${startNumbers[which]}`),
  ...["inQueue", "signed"].map((which) => `/forms/${startNumbers[which]}?PatNum=912`),
  "/forms/0?PatNum=912&SheetDefNum=71&ProcNums=7404.7405&AptNum=9102",
  // An eForm with each kind of question, a signed one, and a new one.
  "/forms/761?Is=eForm&PatNum=912",
  "/forms/762?Is=eForm&PatNum=912",
  "/forms/0?Is=eForm&PatNum=912&EFormDefNum=751",
];

const click = (within, text) => `(() => {
  const one = [...document.querySelectorAll(${JSON.stringify(within)})].find((it) => it.textContent.trim() === ${JSON.stringify(text)});
  one?.click();
  return Boolean(one);
})()`;
const inQueue = `/forms/${startNumbers.inQueue}?PatNum=912`;
/** To the page of an eForm with so many steps, and until what stands there shows. */
const nextPage = (sign) => `(() => {
  if (document.querySelector("main")?.innerText.includes(${JSON.stringify(sign)})) return true;
  [...document.querySelectorAll("main button")].find((one) => one.textContent === "Next page")?.click();
  return false;
})()`;
export const opened = [
  {
    name: "The insurance of an eForm",
    address: "/forms/761?Is=eForm&PatNum=912",
    steps: [nextPage("Primary insurance")],
  },
  { name: "The health of an eForm", address: "/forms/761?Is=eForm&PatNum=912", steps: [nextPage("Your medications")] },
  {
    name: "The box for a signature on a form",
    address: inQueue,
    steps: [
      `(() => {
        if (!document.querySelector("dialog[open]")) document.querySelector("main button[data-state]")?.click();
        return Boolean(document.querySelector("dialog[open]"));
      })()`,
    ],
  },
  {
    name: "A form on paper, with Save a copy",
    address: inQueue,
    steps: [
      click("main button", "More"),
      click("[role=menuitem]", "Create PDF"),
      `Boolean(document.querySelector("[data-panel] iframe"))`,
    ],
  },
  {
    name: "A form that goes out by e-mail",
    address: inQueue,
    steps: [
      click("main button", "More"),
      click("[role=menuitem]", "Email"),
      `Boolean(document.querySelector("[data-panel] textarea"))`,
    ],
  },
];

export const begin = ({ change }) => {
  const { store, answers } = formsAnswers(change, refuse);
  const ofOne = fillingAnswers(store, refuse);
  const ofEForms = eFormAnswers({ refuse, tell: store.putEForm, now: () => moment("2026-12-31T10:00") });
  const ofAll = routes({ ...answers, ...importAnswers(store) });
  return async (asked) => (await ofOne(asked)) ?? ofEForms(asked) ?? ofAll(asked);
};
