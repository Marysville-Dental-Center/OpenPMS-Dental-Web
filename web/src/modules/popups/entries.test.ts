// SPDX-License-Identifier: AGPL-3.0-or-later
import { afterEach, expect, test } from "vitest";
import { type Entry, entriesOf, inOrder, type SortColumn } from "./entries";
import type { Row } from "./rules";
import { cameUp, forgetSeen } from "./seen";

afterEach(forgetSeen);

const row = (PopupNum: number, FName: string, Description: string, more: Partial<Row> = {}): Row => ({
  PopupNum,
  PatNum: 912,
  Description,
  PopupLevel: "Patient",
  IsArchived: false,
  ETag: '"1"',
  LName: "Demo",
  FName,
  MiddleI: "",
  Preferred: "",
  IsOver: false,
  IsForPatient: true,
  ...more,
});
const said = (AutomationNum: number, PatNum: number, name: string) => ({
  AutomationNum,
  PatNum,
  at: 5000,
  name,
  trigger: "ApptComplete",
  text: "Give the made-up leaflet.",
});
const rows = [
  row(32, "Jon", "Payment plan", { PopupLevel: "Family" }),
  row(31, "Ines", "Needs a ride home"),
  row(34, "Ines", "Moved", { IsOver: true, IsArchived: true }),
];
const keys = (entries: readonly Entry[]) => entries.map(({ key }) => key);

test("the automations' stand after what comes up and before the disabled ones, the patient's own first", () => {
  const entries = entriesOf(rows, [said(7, 911, "Demo, Jon"), said(8, 912, "Demo, Ines")], 912);
  expect(keys(entries)).toEqual(["32", "31", "automation 8 912", "automation 7 911", "34"]);
  expect(entries[2]).toMatchObject({ level: "Auto: ApptComplete", seen: 5000, isDisabled: false });
  expect(entries[2]?.row).toBeUndefined();
});

test("by each column, both ways; those that are alike keep the usual order", () => {
  cameUp(31, 9000);
  const entries = entriesOf(rows, [said(7, 911, "Demo, Jon")], 912);
  const by = (column: SortColumn | "", isDown = false) => keys(inOrder(entries, column, isDown));
  const auto = "automation 7 911";
  expect(by("")).toEqual(["32", "31", auto, "34"]);
  expect(by("Patient")).toEqual(["31", "34", "32", auto]);
  expect(by("Patient", true)).toEqual(["32", auto, "31", "34"]);
  expect(by("Level")).toEqual([auto, "32", "31", "34"]);
  expect(by("Disabled", true)).toEqual(["34", "32", "31", auto]);
  // By the time and not by its text; what never came up stands first.
  expect(by("Last Viewed")).toEqual(["32", "34", auto, "31"]);
  expect(by("Deleted", true)).toEqual(["34", "32", "31", auto]);
  expect(by("Popup Message")).toEqual([auto, "34", "31", "32"]);
});
