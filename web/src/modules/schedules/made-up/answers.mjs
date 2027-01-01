// SPDX-License-Identifier: AGPL-3.0-or-later
// Schedules for the made-up web server (dev/world.mjs). The providers are those of the appointment book.
import { needs, refuse } from "../../../../dev/world.mjs";
import { lists as book } from "../../appointments/made-up/day.mjs";
import { makeSchedules } from "./schedules.mjs";

export const rights = ["Schedules"];
export const looks = ["/appointments/schedules", "/appointments/schedules?months=3&view=FullWeek"];
const press = (words) => `(() => {
  const found = [...document.querySelectorAll("button")].find((one) => one.textContent.trim() === "${words}" && !one.ariaDisabled);
  found?.click();
  return Boolean(found);
})()`;
export const opened = [
  {
    name: "One day of the schedules",
    address: "/appointments/schedules",
    steps: [
      `(document.querySelectorAll("[data-day]")[7]?.click(), Boolean(document.querySelector("[data-day]")))`,
      `document.querySelector("[aria-label='Hours, notes and holidays'] li")`,
    ],
  },
  {
    name: "Copying hours",
    address: "/appointments/schedules",
    steps: [
      `document.querySelector("[data-day]")`,
      press("Copy"),
      `/will be added/.test(document.querySelector("[data-panel]")?.textContent)`,
    ],
  },
];

export function begin({ today, change }) {
  const providers = book.Providers.filter((one) => !one.IsHidden).map((one) => one.ProvNum);
  const made = makeSchedules({ today, change, needs, refuse, providers: providers.slice(0, 4), employees: [1, 2] });
  return async ({ name, query, given: body, session, request }) => {
    const route = made.routes[name];
    if (!route) return undefined;
    const answer = route({ query, body, session, ifMatch: request.headers["if-match"] ?? null });
    return { body: answer, etag: made.etag() };
  };
}
