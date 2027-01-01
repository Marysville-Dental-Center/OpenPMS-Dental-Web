// SPDX-License-Identifier: AGPL-3.0-or-later
// The Tools for the made-up web server (dev/world.mjs).
import { needs, pass, refuse, routes } from "../../../../dev/world.mjs";
import { makeTools } from "./tools.mjs";

export const rights = ["AuditTrail", "ViewAppointmentAuditTrail"];
export const looks = ["/audit", "/audit?patient=912&rows=40"];
export const opened = [
  {
    name: "An entry of the audit trail",
    address: "/audit",
    steps: [
      `document.querySelector('[role="row"][aria-rowindex="6"]')?.dispatchEvent(new MouseEvent("dblclick", { bubbles: true })) ?? false`,
    ],
  },
];

export function begin({ today }) {
  const all = makeTools({ today, needs, refuse });
  return routes(
    Object.fromEntries(Object.entries(all).map(([name, give]) => [name, (asked) => give({ ...asked, pass })])),
  );
}
