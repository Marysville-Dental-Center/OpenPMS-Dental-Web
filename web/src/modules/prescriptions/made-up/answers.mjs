// SPDX-License-Identifier: AGPL-3.0-or-later
// The prescriptions for the made-up web server (dev/world.mjs).
import { refuse } from "../../../../dev/world.mjs";
import { lists, makeRx, routeOf } from "./rx.mjs";

export { lists };
export const rights = ["ChartModule", "RxCreate", "RxEdit"];
/** So that one sees what the page says then. */
export const without = { "Fran Dummy": ["RxEdit"] };
export const looks = ["/patients/912/prescriptions", "/patients/871/prescriptions"];

export const begin = ({ today, patients, change, screen }) => {
  const routes = makeRx({ today, patients, refuse, change, screen });
  return (asked) => {
    const found = routeOf(routes, asked.method, asked.path);
    return found?.route({ ...asked, number: found.number });
  };
};
