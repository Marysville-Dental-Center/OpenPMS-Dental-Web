// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { ApiError } from "../../../api/client";
import { wentWrong } from "./saves";

const no = (status: number, code: string) => new ApiError({ type: "", title: "", status, code }, null);

test.each([
  ["no answer at all", new TypeError("Failed to fetch"), false, "open"],
  ["lost behind the web server", no(502, "save_in_doubt"), false, "open"],
  ["a fault of the server", no(500, "internal"), false, "open"],
  ["never sent on", no(502, "api_unreachable"), false, "refused"],
  ["refused", no(422, "state_invalid"), false, "refused"],
  ["the session had ended before", no(401, "session_ended"), false, "refused"],
  ["lost, and the API can't say it any more", no(409, "save_in_doubt"), true, "look"],
  ["lost, and the first try is still running", no(409, "idempotency_in_progress"), true, "open"],
  ["lost, and the server is still away", no(502, "api_unreachable"), true, "open"],
  ["lost, and then refused by the API: so it wasn't done", no(412, "precondition_failed"), true, "refused"],
  ["lost, and the session has ended meanwhile", no(401, "session_ended"), true, "look"],
  ["lost, and the signer's sign-in has ended meanwhile", no(403, "signer_ended"), true, "look"],
])("%s", (_, error, wasLost, is) => {
  expect(wentWrong(error, wasLost)).toBe(is);
});
