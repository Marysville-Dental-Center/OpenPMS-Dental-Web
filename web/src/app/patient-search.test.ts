// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { searchesFor } from "./patient-search";

const searches = (text: string) => searchesFor(text, "2027-01-12");

test.each([
  ["samp", [{ LName: "samp" }, { FName: "samp" }]],
  ["Sample, An", [{ LName: "Sample", FName: "An" }]],
  [", Anna", [{ FName: "Anna" }]],
  ["anna sample", [{ FName: "anna", LName: "sample" }, { LName: "anna", FName: "sample" }, { LName: "anna sample" }]],
  ["3/4/1980", [{ Birthdate: "1980-03-04" }]],
  ["#912", [{ PatNum: 912 }]],
  ["912", [{ PatNum: 912 }, { Phone: "912" }]],
  ["(503) 555-0101", [{ Phone: "5035550101" }, { ClaimNumber: "(503) 555-0101" }]],
  ["anna@example.com", [{ Email: "anna@example.com" }]],
  ["AB12", [{ ChartNumber: "AB12" }, { SubscriberID: "AB12" }, { ClaimNumber: "AB12" }]],
  ["100%", [{ ChartNumber: "100\\%" }, { SubscriberID: "100\\%" }, { ClaimNumber: "100%" }]],
])("%s", (text, expected) => {
  expect(searches(text)).toEqual(expected);
});

test("nothing typed is no search, and not everybody", () => {
  for (const text of ["", "  ", ",", "-"]) expect(searches(text)).toEqual([]);
});
