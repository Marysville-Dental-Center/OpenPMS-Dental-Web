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
