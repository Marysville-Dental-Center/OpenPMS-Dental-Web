// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { newPatientFrom, searchesFor } from "./patient-search";

const searches = (text: string) => searchesFor(text, "2027-01-12");

test.each([
  ["samp", [{ LName: "samp" }, { FName: "samp" }]],
  ["Sample, An", [{ LName: "Sample", FName: "An" }]],
  [", Anna", [{ FName: "Anna" }]],
  ["anna sample", [{ FName: "anna", LName: "sample" }, { LName: "anna", FName: "sample" }, { LName: "anna sample" }]],
  ["03/04/1980", [{ Birthdate: "1980-03-04" }]],
  ["#912", [{ PatNum: 912 }]],
  ["912", [{ PatNum: 912 }, { Phone: "912" }]],
  ["(503) 555-0101", [{ Phone: "5035550101" }, { ClaimNumber: "(503) 555-0101" }]],
  ["anna@example.com", [{ Email: "anna@example.com" }]],
  [
    "AB12",
    [
      { ChartNumber: "AB12" },
      { SubscriberID: "AB12" },
      { ClaimNumber: "AB12" },
      // Last Name of the Windows app takes it as it is typed.
      { LName: "AB12" },
      { FName: "AB12" },
    ],
  ],
  ["100%", [{ ChartNumber: "100\\%" }, { SubscriberID: "100\\%" }, { ClaimNumber: "100%" }]],
])("%s", (text, expected) => {
  expect(searches(text)).toEqual(expected);
});

test("nothing typed is no search, and not everybody", () => {
  for (const text of ["", "  ", ",", "-"]) expect(searches(text)).toEqual([]);
});

test("a new patient begins with what was searched in vain", () => {
  const from = (typed: string, more = {}) => newPatientFrom(typed, more, "2027-01-12");
  expect(from("demo, ines")).toEqual({ LName: "Demo", FName: "Ines" });
  expect(from("Ines van Demo")).toEqual({ LName: "Van Demo", FName: "Ines" });
  expect(from("o'demo")).toEqual({ LName: "O'demo" });
  expect(from("McDemo")).toEqual({ LName: "McDemo" });
  expect(from("03/14/1979")).toEqual({ Birthdate: "1979-03-14" });
  expect(from("555-0142")).toEqual({});
  expect(from("ines demo2")).toEqual({ LName: "Demo2", FName: "Ines" });
  expect(from("AB12345")).toEqual({});
  expect(from("", { LName: "Demo", Birthdate: "1979-03-14" })).toEqual({ LName: "Demo", Birthdate: "1979-03-14" });
});
