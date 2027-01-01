// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import type { ListRows } from "../../app/lists";
import { missingIn, type Rights } from "../../app/rights";
import { favoritesOf, fits, groupsOf } from "./catalog";
import { displayReports, fields } from "./invented";

const lists = (PatFieldDefs: readonly ListRows["PatFieldDefs"][] = [], Prefs: readonly ListRows["Prefs"][] = []) => ({
  DisplayReports: displayReports,
  PatFieldDefs,
  Prefs,
});
/** `Reports` for these reports, 0 for all, and other permissions. */
const rights = (reports: readonly number[], ...others: string[]): Pick<Rights, "missing"> => {
  const granted = [
    ...reports.map((FKey) => ({ PermType: "Reports", FKey })),
    ...others.map((PermType) => ({ PermType })),
  ] as Parameters<typeof missingIn>[0];
  return { missing: (permission, about) => missingIn(granted, permission, about) };
};
const all = rights([0], "UserQuery", "PatientDOBView");
const names = (groups: ReturnType<typeof groupsOf>) =>
  Object.fromEntries(groups.map(({ title, entries }) => [title, entries.map(({ name }) => name)]));

test("the practice's groups in its order, with ours by the alphabet, without what is hidden or has ended", () => {
  expect(names(groupsOf(lists(), all))).toEqual({
    "Production and Income": ["Today", "This Month"],
    Daily: ["Payments"],
    Monthly: ["Aging of A/R"],
    Lists: [
      "Active Patients",
      "Patients - Raw",
      "Patients Sharing an Email Address",
      "Prescriptions",
      "Supply Usage",
      "Treatment Finder",
      "Something New",
    ],
    "Public Health": ["Raw Population Data"],
  });
});

test("the files for Arizona show only where each of their four fields is there once", () => {
  const four = ["spid#", "Eligibility Status", "Household Gross Income", "Household % of Poverty"];
  const has = (...given: string[]) => "Arizona Primary Care" in names(groupsOf(lists(fields(...given)), all));
  expect(has(...four)).toBe(true);
  expect(has(...four.slice(1))).toBe(false);
  expect(has(...four, "SPID#")).toBe(false);
});

test("the export of the EHR shows where the practice uses the EHR", () => {
  const pref = { PrefNum: 1, PrefName: "ShowFeatureEhr", ValueString: "1", Comments: "" };
  expect(names(groupsOf(lists([], [pref]), all)).EHR).toEqual(["Patient List", "EHR Patient Export"]);
});

test("a locked report stays and says what is missing", () => {
  const blocked = (given: Pick<Rights, "missing">) =>
    Object.fromEntries(groupsOf(lists(), given).flatMap(({ entries }) => entries.map((one) => [one.id, one.blocked])));
  const few = blocked(rights([13, 30]));
  expect(few.ODAgingAR).toEqual({});
  expect(few.ODPayments).toEqual({ needs: "Reports: Payments" });
  expect(few.ODPatientsRaw).toEqual({ needs: "User Query" });
  // Each of these is in no list, so the right for any report will do.
  expect(few.PatientsSharingEmail).toEqual({});
  expect(blocked(rights([])).PatientsSharingEmail).toEqual({ needs: "Reports" });
  expect(blocked(all).ODSomethingNew?.why).toBeTruthy();
});

test("favorites are the practice's, by name, without those that one may not open", () => {
  const of = (given: Pick<Rights, "missing">) => favoritesOf(groupsOf(lists(), given)).map(({ name }) => name);
  expect(of(all)).toEqual(["Aging of A/R", "Patients - Raw", "This Month", "Today"]);
  expect(of(rights([1, 3]))).toEqual(["This Month", "Today"]);
});

test("it finds by any words of the name and the group", () => {
  const entries = groupsOf(lists(), all).flatMap((one) => one.entries);
  const found = (typed: string) => entries.filter((one) => fits(one, typed)).map(({ name }) => name);
  expect(found("aging")).toEqual(["Aging of A/R"]);
  expect(found("month prod")).toEqual(["This Month"]);
  expect(found("E-mail")).toEqual(["Patients Sharing an Email Address"]);
  expect(found("").length).toBe(entries.length);
  expect(found("nothing like it")).toEqual([]);
});

test("each report has a name of its own in the list, also one without the program's", () => {
  const nameless = displayReports.slice(0, 2).map((one) => ({ ...one, InternalName: "" }));
  const ids = groupsOf({ ...lists(), DisplayReports: [...nameless, ...displayReports.slice(2)] }, all).flatMap(
    ({ entries }) => entries.map(({ id }) => id),
  );
  expect(ids.every(Boolean)).toBe(true);
  expect(new Set(ids).size).toBe(ids.length);
});
