// SPDX-License-Identifier: AGPL-3.0-or-later
// The EHR page for the made-up web server (dev/world.mjs).
import { refuse } from "../../../../dev/world.mjs";
import { ehrLists, makeEhr, routeOf } from "./ehr.mjs";

export const rights = ["ChartModule", "EhrMeasureEventEdit"];
export const without = { "Fran Dummy": ["EhrMeasureEventEdit"] };
export const lists = ehrLists;
export const looks = [
  "/patients/912/ehr",
  ...[
    "encounters",
    "care-plans",
    "amendments",
    "reminders",
    "not-performed",
    "interventions",
    "ehrsummaryccds",
    "electronic-copy",
    "orders-2011",
    "measures",
    "events",
    "education",
  ].map((part) => `/patients/912/ehr?part=${part}`),
];

export const begin = ({ today, change }) => {
  const routes = makeEhr({ today, refuse, change });
  return (asked) => {
    const found = routeOf(routes, asked.method, asked.path);
    const made = found?.route({ ...asked, number: found.number });
    return made?.file ? { type: "application/pdf", bytes: Buffer.from(made.file) } : made;
  };
};
