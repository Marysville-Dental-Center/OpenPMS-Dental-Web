// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { find, index } from "./find";
import * as names from "./old-names.data";

const lines = index(names, 912);
const first = (typed: string) => find(lines, typed)[0];

test.each([
  ["operatories", "/setup/appointments/operatories"],
  ["appts", "/appointments/book"],
  ["tx plan", "/patients/912/treatment-plan"],
  ["edit claim", "/where/claim"],
  ["claim 4471", "/claims/4471"],
  ["audit", "/audit"],
  ["print setup", "/setup/this-computer"],
  ["setup", "/setup"],
  ["chart", "/patients/912/chart"],
  ["auto note", "/setup/notes"],
  ["merge patients", "/tools/merge/patients"],
  ["definitions", "/setup/definitions"],
  ["log off", "/signin"],
])("%s leads to %s", (typed, address) => {
  expect(first(typed)?.address).toBe(address);
});

test("nothing is found for what isn't there, and nothing is shown twice", () => {
  expect(find(lines, "xyzzy")).toEqual([]);
  expect(find(lines, "  ")).toEqual([]);
  const hits = find(lines, "operatories").map((hit) => `${hit.title} ${hit.address}`);
  expect(new Set(hits).size).toBe(hits.length);
});

test("every window of the Windows app is found by its whole title", () => {
  const lost = names.windows.filter(([title = ""]) => {
    const hits = find(lines, title, 200);
    return /[a-z0-9]/i.test(title) && !hits.some((hit) => hit.title.toLowerCase() === title.toLowerCase());
  });
  expect(lost.map(([title]) => title)).toEqual([]);
});
