// SPDX-License-Identifier: AGPL-3.0-or-later
import { createMemoryHistory } from "@tanstack/react-router";
import { expect, test } from "vitest";
import { addFamily, beginFamily, familyBegun, familyTaken } from "./newFamily";

test("what was typed goes along to Add family, until its form has it", () => {
  const history = createMemoryHistory({ initialEntries: ["/"] });
  beginFamily(history, { LName: "Sample" });
  expect(history.location.pathname).toBe(addFamily);
  expect(JSON.stringify(history.location)).not.toContain("Sample");
  expect(familyBegun()).toEqual({ LName: "Sample" });
  familyTaken();
  expect(familyBegun()).toEqual({});
});

test("who doesn't get there, or leaves before the form stands, has given it up", () => {
  const history = createMemoryHistory({ initialEntries: ["/"] });
  beginFamily(history, { LName: "Sample" });
  history.push("/patients/912/family");
  expect(familyBegun()).toEqual({});
  // An earlier one that ends late takes nothing from a later one.
  beginFamily(history, { LName: "Model" });
  beginFamily(history, { LName: "Muster" });
  expect(familyBegun()).toEqual({ LName: "Muster" });
  familyTaken();
});
