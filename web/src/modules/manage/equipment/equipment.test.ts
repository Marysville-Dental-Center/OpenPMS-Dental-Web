// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { bodyOf, type Equipment, faultsOf, fieldsOf, newSerial, shownOf } from "./equipment";

const piece = (EquipmentNum: number, DatePurchased: string, DateSold: string | null, more = {}): Equipment => ({
  EquipmentNum,
  DatePurchased,
  DateSold,
  Description: "Curing light",
  SerialNumber: `S-${EquipmentNum}`,
  Location: "Op 1",
  ...more,
});
const all = [
  piece(3, "2024-02-06", null),
  piece(1, "2008-05-12", "2024-06-30", { Location: "" }),
  piece(2, "2022-03-28", null, { Description: "Sterilizer" }),
];
const shown = (how: Partial<Parameters<typeof shownOf>[1]>) =>
  shownOf(all, { mode: "All", from: null, to: null, search: "", ...how }).map((one) => one.EquipmentNum);

test("by the day of purchase or sale, within days, and by words", () => {
  expect(shown({})).toEqual([1, 2, 3]);
  expect(shown({ mode: "Sold" })).toEqual([1]);
  expect(shown({ mode: "Purchased", from: "2022-01-01", to: "2022-12-31" })).toEqual([2]);
  // Sold within these days, though bought long before.
  expect(shown({ from: "2024-01-01" })).toEqual([1, 3]);
  expect(shown({ search: "s-3" })).toEqual([3]);
  expect(shown({ search: "STERIL" })).toEqual([2]);
});

test("the fields, and the amounts as the API has them", () => {
  const mine = { ...fieldsOf(all[0] as Equipment), cost: 124_000, value: null };
  expect(bodyOf(mine)).toMatchObject({ Description: "Curing light", PurchaseCost: 1240, MarketValue: 0 });
  expect(bodyOf({ Status: "In use" })).toEqual({ Status: "In use" });
  expect(faultsOf({ ...mine, Description: " ", DatePurchased: null })).toEqual({
    Description: "Please enter a description.",
    DatePurchased: "Please enter date purchased.",
  });
});

test("a serial number that nobody has", () => {
  const numbers = [0, 0, 0, 0, 0.3, 0.3, 0.3, 0.3];
  expect(newSerial(new Set(["1111"]), () => numbers.shift() ?? 0)).toBe("BBBB");
});
