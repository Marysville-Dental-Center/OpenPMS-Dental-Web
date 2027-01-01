// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { toDial } from "./call";

test("what can be dialed of a stored number", () => {
  expect(toDial("(503)555-0100")).toEqual({ number: "(503)555-0100", extension: "" });
  expect(toDial("Hm:(503)555-0100")).toEqual({ number: "(503)555-0100", extension: "" });
  expect(toDial("5035550100")?.number).toBe("(503)555-0100");
  for (const text of ["503-555-0100 x45", "503-555-0100x45", "503-555-0100 ext. 45", "503-555-0100 #45"])
    expect(toDial(text)).toEqual({ number: "503-555-0100", extension: "45" });
  expect(toDial("+1 503 555 0100 after 5")).toEqual({ number: "+1 503 555 0100", extension: "" });
});

test("what a person has to look at first", () => {
  for (const text of [
    null,
    "",
    "none",
    "555",
    "503-555-CARE",
    "503-555-0100 / 503-555-0111",
    "503-555-0100 or 503-555-0111",
    "1234567890123456",
  ])
    expect(toDial(text), String(text)).toBeNull();
});
