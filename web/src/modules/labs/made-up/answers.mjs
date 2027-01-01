// SPDX-License-Identifier: AGPL-3.0-or-later
// The medical labs for the made-up web server (dev/world.mjs).
import { refuse } from "../../../../dev/world.mjs";
import { makeLabs, routeOf } from "./labs.mjs";

export const rights = ["ChartModule", "ImagingModule"];
export const looks = ["/patients/912/labs", "/patients/912/labs?view=reports", "/patients/871/labs"];

export const begin = ({ today, change }) => {
  const routes = makeLabs({ today, refuse, change });
  return (asked) => {
    const found = routeOf(routes, asked.method, asked.path);
    return found?.route({ ...asked, number: found.number });
  };
};
