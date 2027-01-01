// SPDX-License-Identifier: AGPL-3.0-or-later
// The lists of insurance and discount plans for the made-up web server (dev/world.mjs). Other modules have a few plans of their own, which they
// answer themselves; what they don't know comes from here.
import { needs, refuse } from "../../../../dev/world.mjs";
import { makePlans, lists as own } from "./plans.mjs";

export const rights = ["InsPlanEdit", "InsPlanMerge", "InsPlanChangeSubsc"];
export const lists = own;
export const looks = ["/insurance/plans", "/insurance/plans?code=7631", "/insurance/discount-plans?hidden=1"];
const openRow = (words) => `(() => {
  const row = [...document.querySelectorAll("[role=row][aria-selected]")].find((one) => one.textContent.includes("${words}"));
  row?.querySelector("[role=gridcell]")?.dispatchEvent(new MouseEvent("dblclick", { bubbles: true }));
  return Boolean(row);
})()`;
export const opened = [
  {
    name: "One discount plan",
    address: "/insurance/discount-plans",
    steps: [openRow("Example Club"), `document.querySelector("[data-panel] textarea")`],
  },
];

export function begin({ patients }) {
  const made = makePlans({ needs, refuse, people: patients.slice(0, 3) });
  return ({ name, query, given: body, session }) => {
    const route = made.routes[name];
    if (route) return { body: route({ query, body, session }) };
    const [, method, number, more] = /^(GET|PUT) \/discountplans\/(\d+)(\/Patients)?$/.exec(name) ?? [];
    if (!number) return undefined;
    // One of another module's list: it has here what the first of these has.
    if (!made.discounts().some((one) => one.DiscountPlanNum === Number(number)))
      return more
        ? { body: { Items: [] } }
        : {
            body: { ...made.discounts()[0], DiscountPlanNum: Number(number), Description: "Example Club", PatCount: 0 },
            etag: '"1"',
          };
    return { body: more ? made.patients(number) : made.one(method, number, { body, session }), etag: '"1"' };
  };
}
