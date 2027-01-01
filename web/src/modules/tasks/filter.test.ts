// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import {
  byClinics,
  byRegions,
  dateChoices,
  filterFault,
  filterQuery,
  filterText,
  isFiltered,
  noFilter,
  usualFilter,
} from "./filter";
import { practice, withPrefs } from "./invented";

const general = (type: number) => withPrefs({ EasyNoClinics: "0", TasksGlobalFilterType: String(type) });

test("the filter that applies by itself", () => {
  expect(usualFilter("Default", 5, general(3))).toMatchObject({ by: "Clinic", clinics: [5] });
  expect(usualFilter("Region", 5, general(2))).toMatchObject({ by: "Region", regions: [31] });
  expect(usualFilter("None", 5, general(3))).toEqual(noFilter);
  expect(usualFilter(undefined, 5, general(4))).toMatchObject({ by: "Region", regions: [31] });
  // Turned off for the practice, at no clinic, or without regions.
  expect(usualFilter("Clinic", 5, general(0))).toEqual(noFilter);
  expect(usualFilter("Clinic", null, general(3))).toEqual(noFilter);
  expect(usualFilter("Region", 5, { ...general(4), Defs: [] })).toEqual(noFilter);
  const without = withPrefs({ EasyNoClinics: "1", TasksGlobalFilterType: "3" });
  expect(usualFilter("Default", 5, without)).toEqual(noFilter);
  expect(usualFilter("Region", 6, general(4))).toMatchObject({ by: "Region", regions: [] });
});

test("clinics or regions, not both", () => {
  const filter = byRegions(byClinics(noFilter, [5, 0]), [31]);
  expect(filter).toMatchObject({ by: "Region", clinics: [], regions: [31] });
  expect(byClinics(filter, [])).toEqual(noFilter);
});

test("what the API is asked", () => {
  const filter = { ...byClinics(noFilter, [5, 0]), patient: 7, from: "2027-01-12", to: "2027-01-18" };
  expect(filterQuery(filter, true)).toEqual({
    Filter: "Clinic",
    FilterClinicNums: [5, 0],
    FilterPatNum: 7,
    FilterDateFrom: "2027-01-12",
    FilterDateTo: "2027-01-18",
  });
  // Patient and dates are for the tasks of a list.
  expect(filterQuery(filter, false)).toEqual({ Filter: "Clinic", FilterClinicNums: [5, 0] });
  expect(isFiltered({ ...noFilter, patient: 7 }, false)).toBe(false);
  expect(isFiltered({ ...noFilter, patient: 7 }, true)).toBe(true);
  expect(isFiltered(null, true)).toBe(false);
});

test("its words", () => {
  const filter = { ...byClinics(noFilter, [5, 0]), patient: 7, from: "2027-01-12" };
  expect(filterText(filter, practice, "Demo, Ines")).toBe("Main Street, Unassigned, Demo, Ines, from 01/12/2027");
  expect(filterText({ ...noFilter, from: "2027-01-12", to: "2027-01-12" }, practice, "")).toBe("01/12/2027");
  expect(filterFault({ from: "2027-01-12", to: "2027-01-11" })).toBe("End Date cannot be before Start Date.");
  expect(filterFault({ from: "2027-01-12", to: null })).toBeNull();
  expect(dateChoices("2027-01-12")[2]).toEqual({ name: "Next 7 Days", from: "2027-01-12", to: "2027-01-18" });
});
