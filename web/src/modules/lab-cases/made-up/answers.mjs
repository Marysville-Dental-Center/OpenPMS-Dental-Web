// SPDX-License-Identifier: AGPL-3.0-or-later
// The lab cases for the made-up web server (dev/world.mjs).
import { refuse } from "../../../../dev/world.mjs";
import { lists, makeLab, routeOf } from "./lab.mjs";

export { lists };
export const rights = ["AppointmentsModule", "ChartModule", "Setup"];
export const looks = ["/lab-cases", "/lab-cases?view=all", "/lab-cases/1", "/lab-cases/2", "/lists/laboratories"];

export const begin = ({ today, patients, change, screen }) => {
  const routes = makeLab({ today, patients, refuse, change, screen });
  return (asked) => {
    const found = routeOf(routes, asked.method, asked.path);
    return found?.route({ ...asked, number: found.number });
  };
};
