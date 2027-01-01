// SPDX-License-Identifier: AGPL-3.0-or-later
// Settings for the made-up web server (dev/world.mjs).
import { byNumber } from "../../../../dev/world.mjs";
import { makeSetup } from "./setup.mjs";

const setup = makeSetup();
/** As they are now. The operatories are those of the appointment book. */
export const lists = () => ({ ...setup.lists, Operatories: [] });
export const rights = [
  "Setup",
  "DefEdit",
  "SecurityAdmin",
  "BadgeIdEdit",
  "InsPlanChangeAssign",
  "ProviderEdit",
  "ProviderAdd",
  "PatPriProvEdit",
  "ProcCodeEdit",
  "FeeSchedEdit",
  "ProviderFeeEdit",
];
export const looks = [
  "/setup",
  "/setup/definitions/appt-confirmed",
  "/setup/appointments/operatories",
  "/setup/appointments/appointment-types",
  "/setup/preferences/appointment",
  "/setup/security",
  "/lists/providers",
  "/lists/procedure-codes",
  "/setup/security?view=groups",
];

export const begin = () =>
  byNumber(setup.routes, (route, { session, given, query, request }, number, key) => ({
    body: route(session.user.UserNum, given, number, request.headers["if-match"], Object.fromEntries(query)),
    etag: setup.etagOf(key, number),
  }));
