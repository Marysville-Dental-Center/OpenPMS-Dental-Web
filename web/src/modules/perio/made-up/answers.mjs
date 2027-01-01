// SPDX-License-Identifier: AGPL-3.0-or-later
// The perio chart for the made-up web server (dev/world.mjs).
import { byNumber, refuse } from "../../../../dev/world.mjs";
import { perioLists, perioRoutes } from "./perio.mjs";

export const lists = perioLists;
export const rights = ["PerioEdit", "PerioEditCopy"];
export const without = { "Fran Dummy": ["PerioEditCopy"] };
export const looks = ["/patients/912/perio", "/patients/913/perio"];

export const begin = ({ today, change, screen }) =>
  byNumber(
    perioRoutes({ today, problem: refuse, tell: change, beside: screen }),
    async (route, { session, given, answer, request }, number) => ({
      body: await route(session, given, answer, request, number),
    }),
  );
