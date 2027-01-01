// SPDX-License-Identifier: AGPL-3.0-or-later
// My settings and About for the made-up web server (dev/world.mjs).
import { makeMine, updates } from "./mine.mjs";

export const lists = { UpdateHistories: updates };
export const looks = [
  "/me",
  "/me?part=chart",
  "/me?part=log-off",
  "/me?part=email",
  "/me?part=tasks",
  "/me?part=commlog",
  "/me?part=dictation",
  "/me?part=pin",
  "/me?part=keys",
  "/about",
];
const press = (words) => `(() => {
  const found = [...document.querySelectorAll("main button")].find((one) => one.textContent.trim() === "${words}" && !one.ariaDisabled);
  found?.click();
  return Boolean(found);
})()`;
export const opened = [
  {
    name: "Requests of this page",
    address: "/about",
    steps: [press("Requests of this page"), `document.querySelector("main [role=row][aria-rowindex='2']")`],
  },
];

/** The settings themselves others answer too, so only what nobody else has is here. */
const own = new Set([
  "GET /frontdesk/pins/Me",
  "POST /frontdesk/pins/Me/New",
  "GET /health",
  "GET /emailaddresses",
  "GET /alertsubs",
  "POST /preferences/UpdateUserProgramSetting",
]);
export function begin({ today }) {
  const made = makeMine({ UserNum: 1, today });
  return ({ name, body }) => (own.has(name) ? { body: made.routes[name]({ body }) } : undefined);
}
