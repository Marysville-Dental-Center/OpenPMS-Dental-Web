// SPDX-License-Identifier: AGPL-3.0-or-later
// Insurance verification for the made-up web server (dev/world.mjs).
import { needs, refuse } from "../../../../dev/world.mjs";
import { makeWorklist, prefs, statuses } from "./worklist.mjs";

export const rights = ["InsPlanVerifyList", "InsuranceVerification", "PatientDOBView", "PatientSSNView"];
export const lists = {
  Defs: statuses,
  Prefs: Object.entries(prefs).map(([PrefName, ValueString]) => ({ PrefName, ValueString })),
  GroupPermissions: [
    { GroupPermKey: "grouppermission-verify-1", UserGroupNum: 21, PermType: "InsPlanVerifyList", FKey: 0 },
    { GroupPermKey: "grouppermission-verify-2", UserGroupNum: 22, PermType: "InsPlanVerifyList", FKey: 0 },
  ],
};
const page = "/appointments/insurance-verification";
export const looks = [page, `${page}?list=past`];
const mark = `(() => {
  const cell = document.querySelectorAll("[role=row][aria-selected]")[1]?.querySelectorAll("[role=gridcell]")[2];
  cell?.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, pointerType: "mouse", button: 0 }));
  return Boolean(cell);
})()`;
const press = (words) => `(() => {
  const found = [...document.querySelectorAll("main button")].find((one) => one.textContent.trim() === "${words}" && !one.ariaDisabled);
  found?.click();
  return Boolean(found);
})()`;
export const opened = [
  { name: "One verification beside the list", address: page, steps: [mark, `document.querySelector("main aside h2")`] },
  {
    name: "Status and note of a verification",
    address: page,
    steps: [mark, press("Status and note"), `document.querySelector("[data-panel] textarea")`],
  },
  {
    name: "Filters of insurance verification",
    address: page,
    steps: [press("All filters"), `document.querySelector("[data-panel] input")`],
  },
];

export function begin({ today, change, patients }) {
  const made = makeWorklist({ today, change, needs, refuse, people: patients });
  return ({ name, query, given: body, session }) => {
    const route = made.routes[name];
    if (route) return { body: route({ query, body, session }) };
    const found = /^POST \/insverifies\/(\d+)\/Verify$/.exec(name);
    return found ? { body: made.verify(session, Number(found[1])) } : undefined;
  };
}
