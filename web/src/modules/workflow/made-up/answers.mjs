// SPDX-License-Identifier: AGPL-3.0-or-later
// Workflow for the made-up web server (dev/world.mjs).
import { pass, refuse, routes } from "../../../../dev/world.mjs";
import { makeWorkflow } from "./workflow.mjs";

export const rights = ["WorkflowSetup", "FamilyModule", "SecurityAdmin"];
export const looks = [
  "/workflow",
  "/workflow?tab=history",
  "/workflow?tab=jobs",
  "/workflow?tab=templates",
  "/workflow?tab=settings",
];

const openJob = `(() => {
  const cell = [...document.querySelectorAll("[role=gridcell]")].find((one) => one.textContent.startsWith("Reminders"));
  cell?.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, pointerType: "mouse", button: 0 }));
  return Boolean(document.querySelector("[data-panel] fieldset"));
})()`;
export const opened = [
  { name: "A job of Workflow", address: "/workflow?tab=jobs", steps: [openJob] },
  {
    name: "What a job would do",
    address: "/workflow?tab=jobs",
    steps: [
      openJob,
      `(() => {
        [...document.querySelectorAll("[data-panel] button")].find((one) => one.textContent === "Preview")?.click();
        return Boolean(document.querySelector("[data-panel] [role$=grid]"));
      })()`,
    ],
  },
  {
    name: "Another job of Workflow",
    address: "/workflow?tab=jobs",
    steps: [
      `(() => {
        [...document.querySelectorAll("main button")].find((one) => one.textContent === "Add")?.click();
        return Boolean(document.querySelector("[data-panel] li"));
      })()`,
    ],
  },
];

export function begin({ patients }) {
  const workflow = makeWorkflow({ people: patients, refuse });
  const isOurs = ({ given, query }) => (query.get("Part") ?? given.Part) === "Workflow";
  return routes({
    ...workflow.routes,
    "GET /settings/catalog": (asked) => (isOurs(asked) ? workflow.catalog() : pass),
    "GET /settings/values": (asked) => (isOurs(asked) ? workflow.values() : pass),
    "PUT /settings/values": (asked) => (isOurs(asked) ? workflow.setValues(asked.given.Values) : pass),
    "POST /records/Names": ({ given }) => workflow.names(given.Records),
  });
}
