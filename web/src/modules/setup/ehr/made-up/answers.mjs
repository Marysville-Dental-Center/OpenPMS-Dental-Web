// SPDX-License-Identifier: AGPL-3.0-or-later
// The setup of the EHR for the made-up web server (dev/world.mjs).
import { makeEhr, lists as own } from "./ehr.mjs";

export const rights = ["SecurityAdmin"];
export const lists = own;
const page = "/setup/ehr";
export const looks = [
  page,
  `${page}?view=users`,
  `${page}?view=settings`,
  `${page}?view=identifiers`,
  `${page}?view=vaccines`,
];
const press = (words) => `(() => {
  const found = [...document.querySelectorAll("main button")].find((one) => one.textContent.trim().startsWith("${words}") && !one.ariaDisabled);
  found?.click();
  return Boolean(found);
})()`;
export const opened = [
  {
    name: "One CDS trigger",
    address: page,
    steps: [press("Sample medicine and"), `document.querySelector("[data-panel] li")`],
  },
];

export function begin() {
  const made = makeEhr();
  return ({ name, body }) => {
    const number = Number(/\/(\d+)$/.exec(name)?.[1]) || undefined;
    const route = made.routes[number ? name.replace(/\/\d+$/, "/{}") : name];
    if (!route) return undefined;
    const given = route(body, number);
    // A row that is another module's.
    return number && given === undefined && name.startsWith("GET") ? undefined : { body: given };
  };
}
