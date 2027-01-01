// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { isFiltered, nobody, noFilters, searchFault, searchOf, wholeNumber } from "./contact-lists";
import { contact } from "./invented";
import { durationText, oneLine, phoneText, statusLines } from "./words";

test("a tab is a status, and All has a filter for it", () => {
  const asked = (...given: Parameters<typeof searchOf>) => searchOf(...given);
  const page = { Sort: "Heard", Offset: 0, Limit: 100 };
  expect(asked("Lost", { ...noFilters, status: "Spam" }, 0)).toEqual({ Stage: "Lost", ...page });
  expect(asked("All", { ...noFilters, status: "Spam" }, 0)).toEqual({ Stage: "Spam", ...page });
  expect(asked("All", noFilters, 200)).toEqual({ ...page, Offset: 200 });
});

test("nobody and not known are filters too", () => {
  const filters = { ...noFilters, search: " mock ", assigned: 0, source: "", isDue: true, reached: "Tried" } as const;
  expect(searchOf("All", filters, 0)).toMatchObject({
    Q: "mock",
    AssignedUserNum: 0,
    ReferralSource: "",
    FollowUpDue: true,
    Contacted: "Tried",
  });
  expect(isFiltered({ ...noFilters, assigned: 0 })).toBe(true);
  expect(isFiltered({ ...noFilters, source: "" })).toBe(true);
  expect(isFiltered({ ...noFilters, sort: "Name", search: " " })).toBe(false);
});

test("a number needs three digits, and a whole one can be added", () => {
  expect(searchFault("50")).toBeTruthy();
  expect(searchFault("503")).toBeUndefined();
  expect(searchFault("Al")).toBeUndefined();
  expect(wholeNumber("(503) 555-0100")).toBe("+15035550100");
  expect(wholeNumber("1 503.555.0100")).toBe("+15035550100");
  expect(wholeNumber("555-0100")).toBeUndefined();
  const found = (search: string, more = {}) => nobody("Lead", { ...noFilters, search, ...more });
  expect(found("503 555 0100")).toEqual({
    title: "No contacts match",
    canSearchAll: true,
    canAdd: "+15035550100",
  });
  expect(found("503 555 0100", { isDue: true }).canAdd).toBeUndefined();
  expect(nobody("All", noFilters).about).toBeTruthy();
});

test("numbers, lengths and what comes from outside", () => {
  expect([phoneText("+15035550100"), phoneText("72466"), phoneText(null)]).toEqual([
    "(503) 555-0100",
    "72466",
    "(no caller ID)",
  ]);
  expect(["00:03:12", "01:03:12", "00:00:09", null, "soon"].map(durationText)).toEqual([
    "3:12",
    "1:03:12",
    "0:09",
    "",
    "soon",
  ]);
  expect(oneLine("  a\r\n\u0007 b  ")).toBe("a b");
  expect(oneLine("x".repeat(400))).toHaveLength(303);
  expect(statusLines(contact(1, { Stage: "ExistingPatient" }))).toEqual({
    text: "Patient",
    about: "already a patient",
  });
  expect(statusLines(contact(1, { Stage: "Lost", LostReason: "TooFar" }))).toEqual({
    text: "Not going ahead",
    about: "Too far away",
  });
});
