// SPDX-License-Identifier: AGPL-3.0-or-later
// A patient's forms for the made-up web server (dev/world.mjs).
import { refuse, routes } from "../../../../dev/world.mjs";
import { fillingAnswers } from "./filling.mjs";
import { formsAnswers, lists, startNumbers } from "./forms.mjs";
import { importAnswers } from "./importing.mjs";

export { lists };
export const rights = ["SheetEdit", "SheetDelete", "EFormEdit", "EFormDelete"];
/** The two that can be imported; a stored sheet in the kiosk's queue, a signed one, and a new one with a table of procedures. */
export const looks = [
  ...[912, 1204].map((number) => `/patients/${number}/forms`),
  ...["answers", "history"].map((which) => `/patients/912/forms?Import=${startNumbers[which]}`),
  ...["inQueue", "signed"].map((which) => `/forms/${startNumbers[which]}?PatNum=912`),
  "/forms/0?PatNum=912&SheetDefNum=71&ProcNums=7404.7405&AptNum=9102",
];

const inQueue = `/forms/${startNumbers.inQueue}?PatNum=912`;
export const opened = [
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
];

export const begin = ({ change }) => {
  const { store, answers } = formsAnswers(change, refuse);
  const ofOne = fillingAnswers(store, refuse);
  const ofAll = routes({ ...answers, ...importAnswers(store) });
  return async (asked) => (await ofOne(asked)) ?? ofAll(asked);
};
