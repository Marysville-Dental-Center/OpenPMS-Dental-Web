// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import {
  asksToDelete,
  automationOf,
  daysFault,
  deletesText,
  faultOf,
  itemsOf,
  lastRunOf,
  type Stored,
  storedOf,
} from "./automation";

const stored: Stored = {
  FamilyBalancerEnabled: "0",
  FamilyBalancerTimeRun: "2026-12-01 02:30:00",
  FamilyBalancerUseFIFO: "1",
  FamilyBalancerChangedSinceUseLastDayRun: "0",
  FamilyBalancerChangedSinceNumDays: "14",
  FamilyBalancerDeleteAllTransfers: "0",
};
const begun = automationOf(stored);

test("the six settings as the panel shows them", () => {
  const prefs = Object.entries(stored).map(([PrefName, ValueString]) => ({ PrefName, ValueString }));
  expect(storedOf(prefs as never)).toEqual(stored);
  expect(begun).toEqual({ isEnabled: false, time: 150, logic: "Fifo", since: "Days", days: "14", deletes: false });
  const run = (ValueString: string) => lastRunOf([{ PrefName: "FamilyBalancerDateLastRun", ValueString }] as never);
  expect([run("0001-01-01 00:00:00"), run("2026-12-30 00:00:00")]).toEqual([null, "12/30/2026"]);
});

test("only what was changed is sent, with the value from before; the days only where they count", () => {
  expect(itemsOf(stored, begun)).toEqual([]);
  expect(itemsOf(stored, { ...begun, time: 0, logic: "Rigorous" })).toEqual([
    { PrefName: "FamilyBalancerTimeRun", ValueString: "0001-01-01 00:00:00", ValueOld: "2026-12-01 02:30:00" },
    { PrefName: "FamilyBalancerUseFIFO", ValueString: "0", ValueOld: "1" },
  ]);
  expect(itemsOf(stored, { ...begun, days: "07" })).toEqual([
    { PrefName: "FamilyBalancerChangedSinceNumDays", ValueString: "7", ValueOld: "14" },
  ]);
  expect(itemsOf(stored, { ...begun, since: "LastRun", days: "x" })).toEqual([
    { PrefName: "FamilyBalancerChangedSinceUseLastDayRun", ValueString: "1", ValueOld: "0" },
  ]);
});

test("a time is needed, and a number of days where they count", () => {
  expect(faultOf(begun)).toBeUndefined();
  expect(faultOf({ ...begun, time: null })).toBe("Please enter a valid Time To Run.");
  for (const days of ["", "-1", "x", "256"]) expect(faultOf({ ...begun, days })).toMatch(/number of Days Before Today/);
  expect(daysFault({ ...begun, since: "LastRun", days: "" })).toBeUndefined();
});

test("deleting is asked about when it is new, and the question says what goes", () => {
  const deletes = { ...begun, deletes: true };
  expect([asksToDelete(stored, begun), asksToDelete(stored, deletes)]).toEqual([false, true]);
  const already = { ...stored, FamilyBalancerDeleteAllTransfers: "1" };
  expect(asksToDelete(already, { ...deletes, logic: "Rigorous" })).toBe(false);
  expect(asksToDelete(already, { ...deletes, isEnabled: true })).toBe(true);
  expect(deletesText({ ...deletes, isEnabled: true }, null)).toMatch(
    /^Each day at 2:30 AM this deletes all income transfers of the families that were changed today or in the 14 days before, whatever their date: the payments of 0\.00 without a payment type\./,
  );
  expect(deletesText({ ...deletes, days: "0" }, null)).toMatch(/^Once it is enabled, .* changed today, /);
  expect(deletesText({ ...deletes, since: "LastRun" }, null)).toContain("every family, as it has never run");
  expect(deletesText({ ...deletes, since: "LastRun" }, "12/30/2026")).toContain("changed since the last run");
});
