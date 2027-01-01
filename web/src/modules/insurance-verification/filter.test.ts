// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { addressFor, countOf, type Filter, filterOf, queryFor, rangeOf } from "./filter";
import { prefs as usual } from "./made-up/worklist.mjs";

const prefsOf = (own: Record<string, string> = {}) =>
  Object.entries({ ...usual, ...own }).map(([PrefName, ValueString]) => ({
    PrefName,
    ValueString,
  })) as unknown as Parameters<typeof filterOf>[1];
const today = "2027-01-12";
const ask = (address: Record<string, string>, own?: Record<string, string>) => {
  const prefs = prefsOf(own);
  return queryFor(filterOf(address, prefs, 1), prefs, 1, today);
};

test("what the practice has set isn't sent, and what was typed is", () => {
  expect(ask({})).toEqual({});
  expect(ask({ max: "10", "m-benefits": "60" })).toEqual({
    DateTo: "2027-01-22",
    BenefitEligibilityDaysMedicaid: 60,
  });
  expect(ask({ min: "2" })).toEqual({ DateFrom: "2027-01-14" });
  // Past due has the days of the practice, whatever is typed for those ahead.
  expect(ask({ list: "past", max: "10", enrollment: "5" })).toEqual({ PastDue: true, PatientEnrollmentDays: 5 });
});

test("whose rows: mine, everybody's, nobody's, and who was chosen", () => {
  expect(ask({ list: "mine" })).toEqual({ UserNum: 1 });
  expect(ask({ list: "assign", user: "4" })).toEqual({ UserNum: 0 });
  expect(ask({ list: "all", user: "4" })).toEqual({ UserNum: 4 });
  expect(ask({ list: "all", user: "0" })).toEqual({ UserNum: 0 });
  const mine = { InsVerifyDefaultToCurrentUser: "1" };
  expect(ask({}, mine)).toEqual({ UserNum: 1 });
  expect(ask({ list: "past" }, mine)).toEqual({ PastDue: true, UserNum: 1 });
  expect(ask({ list: "past", user: "all" }, mine)).toEqual({ PastDue: true });
});

test("with clinics chosen the regions say nothing more", () => {
  expect(ask({ regions: "8,9" })).toEqual({ Regions: [8, 9] });
  expect(ask({ regions: "8", clinics: "0,3" })).toEqual({ ClinicNums: [0, 3] });
  expect(ask({ carriers: "1;drop", status: "x", filing: "medicaid" })).toEqual({ Filing: "Medicaid" });
});

test("the address has only what isn't as usual, and gives the same filter back", () => {
  const prefs = prefsOf();
  const filter: Filter = {
    ...filterOf({ list: "past" }, prefs, 1),
    user: 0,
    status: 7401,
    carriers: [2, 5],
    filing: "Standard",
  };
  const address = addressFor(filter, prefs, 1);
  expect(Object.fromEntries(Object.entries(address).filter(([, value]) => value !== undefined))).toEqual({
    list: "past",
    user: "0",
    status: "7401",
    carriers: "2,5",
    filing: "standard",
  });
  expect(filterOf(address, prefs, 1)).toEqual(filter);
  expect(countOf(filter, prefs, 1)).toBe(4);
});

test("the days above the list are those of both kinds of plans, or of the one that shows", () => {
  const range = (address: Record<string, string>) => rangeOf(filterOf(address, prefsOf(), 1), prefsOf(), today);
  expect(range({})).toEqual({ from: "2027-01-12", to: "2027-01-26" });
  expect(range({ filing: "standard" })).toEqual({ from: "2027-01-12", to: "2027-01-19" });
  expect(range({ list: "past" })).toEqual({ from: "2027-01-05", to: "2027-01-11" });
});
