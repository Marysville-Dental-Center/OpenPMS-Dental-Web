// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { ApiError } from "../api/client";
import { noTexting } from "./texting";

const refused = (title: string) => new ApiError({ type: "", title, status: 409, code: "sending_disabled" }, null);

test("no text service and texts that are turned off are two things, and both are said where nobody knows which", () => {
  expect(noTexting(refused("No text service is set up"))).toBe("No text service is set up.");
  expect(noTexting(refused("Texting is turned off"))).toMatch(/^Texting is turned off for the practice/);
  expect(noTexting(undefined, false)).toMatch(/^No text service is set up/);
  expect(noTexting(undefined, true)).toMatch(/^Texting is turned off/);
  expect(noTexting()).toMatch(/no text service is set up on the server, or texting is turned off/);
});
