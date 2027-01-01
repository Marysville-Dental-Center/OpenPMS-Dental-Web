// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { duration } from "./Events";
import {
  criterionText,
  groupNames,
  isOverTheirs,
  lacksRequest,
  observationFault,
  observationRows,
  observationsBody,
  overNewer,
  partOf,
  spaced,
} from "./ehr";

const observation = (VaccineObsNum: number, VaccineObsNumGroup = VaccineObsNum) => ({
  VaccineObsNum,
  VaccineObsNumGroup,
  ValReported: `v${VaccineObsNum}`,
});

test("a part that nobody knows is the first one", () => {
  expect(partOf(undefined)).toBe("vaccines");
  expect(partOf("nonsense")).toBe("vaccines");
  expect(partOf("care-plans")).toBe("care-plans");
  expect(partOf("events")).toBe("events");
});

test("the API's names as words", () => {
  expect(spaced("HistoricalOtherProvider")).toBe("Historical Other Provider");
  expect(spaced("CPOE_MedOrdered")).toBe("CPOE Med Ordered");
});

test("groups: only those with several have a name, and each says its own", () => {
  const rows = observationRows([observation(1), observation(2), observation(3, 2)]);
  expect(groupNames(rows)).toEqual(["", "Group 1", "Group 1"]);
  expect(observationsBody(rows)).toEqual([
    { VaccineObsNum: 1, Group: 0 },
    { VaccineObsNum: 2, Group: 1 },
    { VaccineObsNum: 3, Group: 1 },
  ]);
});

test("a colleague's new observations join mine, and none is deleted unseen", () => {
  const base = [observation(1), observation(2), observation(3)];
  const [first, second, third] = observationRows(base);
  if (!first || !second || !third) throw new Error("three");
  const rows = [first, { ...second, changes: { ValReported: "mine" } }, third];
  const current = [{ ...observation(1), ValReported: "theirs" }, observation(4, 1), observation(5)];
  const now = overNewer(rows, base, current);
  expect(now.map(({ stored, changes }) => [stored?.VaccineObsNum, stored?.ValReported, changes.ValReported])).toEqual([
    [1, "theirs", undefined],
    // They deleted 2, which I have changed: it is a new one. 3 is gone.
    [undefined, undefined, "mine"],
    [4, "v4", undefined],
    [5, "v5", undefined],
  ]);
  expect(groupNames(now)).toEqual(["Group 1", "", "Group 1", ""]);
  // One that I took out stays out.
  expect(overNewer([first], base, [observation(1), observation(2)])).toHaveLength(1);
});

test("an observation that both have changed", () => {
  const base = [observation(1), observation(2)];
  const [first, second] = observationRows(base);
  if (!first || !second) throw new Error("two");
  const mine = [{ ...first, changes: { ValReported: "mine" } }, second];
  const theirs = (at: number) => base.map((one, index) => (index === at ? { ...one, ValReported: "theirs" } : one));
  expect([isOverTheirs(mine, base, theirs(0)), isOverTheirs(mine, base, theirs(1))]).toEqual([true, false]);
  expect(isOverTheirs(mine, base, [observation(2)])).toBe(true);
  expect(isOverTheirs(mine, base, structuredClone(base))).toBe(false);
});

test("what an observation lacks", () => {
  expect(observationFault({ ValReported: " " })).toBe("Missing value.");
  expect(observationFault({ ValType: "Numeric", ValReported: "x" })).toBe("Value must be a valid number.");
  expect(observationFault({ ValType: "Numeric", ValReported: "1.5" })).toBe("Missing units.");
  expect(observationFault({ ValType: "DateAndTime", ValReported: "x" })).toBe("Value must be a valid date and time.");
  expect(observationFault({ ValReported: "1", IdentifyingCode: "FundPgmEligCat" })).toBe("Missing method code.");
  expect(observationFault({ ValType: "Text", ValReported: "anything" })).toBeNull();
});

test("a copy given without a request of the last days", () => {
  const asked = [{ EventType: "ElectronicCopyRequested", DateTEvent: "2026-12-26T08:00:00-08:00" }] as const;
  expect(lacksRequest(asked, "2026-12-26")).toBe(false);
  expect(lacksRequest(asked, "2026-12-27")).toBe(true);
});

test("what a reminder goes by", () => {
  expect(criterionText({ ReminderCriterion: "Problem", CriterionFK: 4 }, {})).toBe("Problem = (problem deleted)");
  expect(criterionText({ ReminderCriterion: "Gender", CriterionValue: "Female" }, {})).toBe("Gender is Female");
  expect(criterionText({ ReminderCriterion: "LabResult", CriterionValue: "fats" }, {})).toBe("Lab Result fats");
});

test("how long tobacco was used", () => {
  expect(duration("2014-09-30", "2026-12-31")).toBe("12y 3m");
  expect(duration("2025-12-31", "2026-12-30")).toBe("0y 11m");
  expect(duration("2027-01-02", "2027-01-01")).toBe("");
});
