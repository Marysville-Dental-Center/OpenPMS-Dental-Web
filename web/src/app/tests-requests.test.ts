// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { faultsOfRequest } from "./tests-requests";

const sent = (method: string, path: string, body?: unknown) =>
  faultsOfRequest(`/api/v1${path}`, {
    method,
    ...(body !== undefined && { body: body instanceof Blob ? body : JSON.stringify(body) }),
  }).map(({ field, message }) => `${field}: ${message}`);

test("what fits is taken", () => {
  expect(sent("POST", "/medications/Merge", { IntoNum: 1, FromNum: 2 })).toEqual([]);
  expect(sent("GET", "/appointments/Period?DateFrom=2026-12-31&DateTo=2026-12-31&OperatoryNums=1,2")).toEqual([]);
  // A reference to another shape, and one of several shapes.
  expect(
    sent("POST", "/patients/Merge", { PatNumFrom: 1, PatNumInto: 2, PatFieldsKeep: "From", PatFieldsFromMerged: [] }),
  ).toEqual([]);
  // What isn't the API's is nobody's business here.
  expect(faultsOfRequest("/app/session", { method: "POST", body: "{}" })).toEqual([]);
});

test("a member that is missing, unknown or of the wrong kind", () => {
  expect(sent("POST", "/medications/Merge", { IntoNum: 1 })).toEqual(["FromNum: is missing"]);
  // Null is a value like another one: a server refuses a member that it doesn't know, whatever stands in it.
  expect(sent("POST", "/medications/Merge", { IntoNum: 1, FromNum: 2, ETags: null })).toEqual([
    "ETags: is not a member",
  ]);
  expect(sent("POST", "/medications/Merge", { IntoNum: 1, FromNum: "2" })).toEqual(["FromNum: integer, not string"]);
  expect(sent("POST", "/medications/Merge", { IntoNum: 1, FromNum: 0 })).toEqual(["FromNum: 1 or more"]);
  expect(sent("POST", "/insplans/3/Merge", { PlanNums: [] })).toEqual(["PlanNums: at least 1 of them"]);
  expect(sent("POST", "/insplans/3/Merge", { PlanNums: [4, null] })).toEqual(["PlanNums[1]: integer, not null"]);
  expect(sent("POST", "/patients/Merge", { PatNumFrom: 1, PatNumInto: 2, PatFieldsKeep: "Both" })).toEqual([
    "PatFieldsKeep: one of Into, From",
  ]);
});

test("a time has its offset, and a day is one of the calendar", () => {
  const visit = (DateTimeService: string) =>
    sent("POST", "/orthocharts/Save", { PatNum: 1, Rows: [{ DateTimeService, Cells: [] }] });
  const words = "a date-time with an offset (RFC 3339), or null";
  expect(visit("2026-12-31T00:00:00")).toEqual([`Rows[0].DateTimeService: ${words}`]);
  expect(visit("2026-02-30T00:00:00-08:00")).toEqual([`Rows[0].DateTimeService: ${words}`]);
  for (const time of ["2026-12-31T00:00:00-08:00", "2026-12-31T08:00:00Z", "2026-12-31T08:00:00.123+00:00"])
    expect(visit(time)).toEqual([]);
  expect(sent("GET", "/appointments/Period?DateFrom=12/31/2026&DateTo=2026-12-31")).toEqual([
    "DateFrom: a day, as 2027-01-31",
  ]);
});

test("the address and the body as a whole", () => {
  expect(sent("GET", "/appointments/Period?DateFrom=2026-12-31&DateTo=2026-12-31&Colour=1")).toEqual([
    "?Colour: is not a parameter",
  ]);
  expect(sent("GET", "/appointments/seven/Edit")).toEqual(["AptNum: integer, not string"]);
  expect(sent("POST", "/medications/Merge")).toEqual(["body: is missing"]);
  expect(sent("GET", "/nowhere/7")).toEqual(["GET /nowhere/7: no such operation"]);
  // The web server puts the computer's name in itself.
  expect(sent("POST", "/claims/14/TakeEditLock", {}).filter((one) => one.startsWith("ComputerName"))).toEqual([]);
});

test("what only a later server lists is known by its own name, and any other value isn't", () => {
  const day = "/appointments/Period?DateFrom=2026-12-31&DateTo=2026-12-31&Parts=Appointments";
  expect(sent("GET", `${day},ReadyComparisons`)).toEqual([]);
  expect(sent("GET", `${day},ReadyForever`)).toEqual([expect.stringMatching(/^Parts\[1\]: one of /)]);
});
