// SPDX-License-Identifier: AGPL-3.0-or-later
// Popups for the made-up web server (dev/world.mjs).
import { byNumber } from "../../../../dev/world.mjs";
import { makePopups } from "./popups.mjs";

export const begin = ({ today, patients }) =>
  byNumber(makePopups({ today, people: patients }).routes, (route, { session, given, request }, number) => ({
    body: route(session.user.UserNum, given, number, request.headers["if-match"]),
  }));
