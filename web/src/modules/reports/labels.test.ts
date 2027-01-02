// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import {
  type Carrier,
  carriersBetween,
  type Label,
  linesOf,
  monthsOn,
  nextMonth,
  ofPerson,
  papersOf,
  readMonthDay,
  sheetsOf,
  shortLinesOf,
} from "./labels";

const label = (more: Partial<Label> = {}): Label => ({
  name: "Ada Mockup",
  address: "66 Sample Street",
  address2: "",
  city: "Sampletown",
  state: "OR",
  zip: "97000",
  ...more,
});

test("the lines of a label, without what is empty", () => {
  expect(linesOf(label())).toEqual(["Ada Mockup", "66 Sample Street", "Sampletown, OR   97000"]);
  expect(linesOf(label({ address2: "Apt. 4", city: "", state: "", zip: "" }))).toEqual([
    "Ada Mockup",
    "66 Sample Street",
    "Apt. 4",
  ]);
  expect(shortLinesOf(label({ address2: "Apt. 4" }))[1]).toBe("66 Sample Street, Apt. 4");
  const person = { LName: "Demo", FName: "Jay", MiddleI: "", Address: "", Address2: "", City: "", State: "", Zip: "" };
  expect(ofPerson(person).name).toBe("Jay Demo");
});

test("used labels stay free on the first sheet only, and each has its place on the paper", () => {
  const sheets = sheetsOf(
    Array.from({ length: 30 }, () => label()),
    4,
  );
  expect(sheets.map((sheet) => sheet.length)).toEqual([30, 4]);
  expect(sheets[0]?.slice(0, 5).map(Boolean)).toEqual([false, false, false, false, true]);
  const [first, second] = papersOf(sheets);
  expect(first?.Fields).toHaveLength(26);
  expect(first?.Fields[0]).toMatchObject({ XPos: 325, YPos: 175 });
  expect(first?.Fields.at(-1)).toMatchObject({ XPos: 600, YPos: 975 });
  expect(second?.Fields[0]).toMatchObject({ XPos: 50, YPos: 75 });
  expect(sheetsOf([], 4)).toEqual([]);
});

test("insurance companies from one to another by name and address, whatever the capital letters", () => {
  const carrier = (CarrierNum: number, CarrierName: string, Address: string, City = ""): Carrier => ({
    CarrierNum,
    CarrierName,
    Address,
    Address2: "",
    City,
    State: "",
    Zip: "",
  });
  const all = [
    carrier(1, "sample Plan", "2 Road"),
    carrier(2, "Example", "1 Road", "B"),
    carrier(3, "Example", "1 Road", "A"),
    carrier(4, "Trial", "1 Road"),
    carrier(5, "Example", "9 Road"),
  ];
  const [sample, example] = all as [Carrier, Carrier];
  expect(carriersBetween(all, example, sample).map(({ CarrierNum }) => CarrierNum)).toEqual([3, 2, 5, 1]);
  expect(carriersBetween(all, sample, example)).toEqual([]);
});

test("birthdays: next month, a month on, and days that are none", () => {
  expect(nextMonth("2026-12-31")).toEqual({ from: "01-01", to: "01-31" });
  expect(nextMonth("2027-01-12")).toEqual({ from: "02-01", to: "02-29" });
  expect(monthsOn({ from: "01-01", to: "01-31" }, 1)).toEqual({ from: "02-01", to: "02-29" });
  expect(monthsOn({ from: "02-01", to: "02-29" }, 1)).toEqual({ from: "03-01", to: "03-31" });
  expect(monthsOn({ from: "01-10", to: "01-20" }, -1)).toEqual({ from: "12-10", to: "12-20" });
  expect(readMonthDay("3/4")).toBe("03-04");
  expect(readMonthDay("2/30")).toBeUndefined();
  expect(readMonthDay("13/1")).toBeUndefined();
});
