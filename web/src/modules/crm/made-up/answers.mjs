// SPDX-License-Identifier: AGPL-3.0-or-later
// The CRM for the made-up web server (dev/world.mjs).
import { refuse, routes } from "../../../../dev/world.mjs";
import { makeCrm } from "./crm.mjs";

export const rights = ["CommContacts", "TextMessageView", "TextMessageSend", "PatientEdit", "CommlogEdit"];
export const looks = [
  "/crm",
  "/crm?view=closed",
  "/crm?tab=Lead",
  "/crm?tab=calls",
  "/crm?tab=voicemail",
  "/crm?tab=sync",
  "/crm?contact=83",
  "/crm?contact=90",
];

export function begin() {
  const crm = makeCrm({ refuse });
  return routes(
    Object.fromEntries(
      Object.entries(crm.routes).map(([name, answer]) => [
        name,
        (asked) => answer({ ...asked, user: asked.session.user.UserNum }),
      ]),
    ),
  );
}
