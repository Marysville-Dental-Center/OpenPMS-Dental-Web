// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { ageAt, bodyOf, draftOf, faultsOf, nextPerson, orderAfter } from "./screening";

test("an age is in full years", () => {
  expect(ageAt("2018-01-12", "2027-01-12")).toBe(9);
  expect(ageAt("2018-01-13", "2027-01-12")).toBe(8);
  expect(ageAt("2018-12-31", "2027-01-12")).toBe(8);
  expect([ageAt(null, "2027-01-12"), ageAt("2028-01-01", "2027-01-12")]).toEqual([null, null]);
});

test("whose turn it is: from there on, round to the beginning, and only who is allowed", () => {
  const one = (ScreenPatNum: number, PatScreenPerm: "Allowed" | "Absent") => ({ ScreenPatNum, PatScreenPerm });
  const all = [one(1, "Allowed"), one(2, "Absent"), one(3, "Allowed"), one(4, "Allowed")];
  const isDone =
    (...nums: number[]) =>
    (each: { ScreenPatNum?: number }) =>
      nums.includes(each.ScreenPatNum ?? 0);
  expect(nextPerson(all, isDone(), 1)?.ScreenPatNum).toBe(3);
  expect(nextPerson(all, isDone(3, 4), 2)?.ScreenPatNum).toBe(1);
  expect(nextPerson(all, isDone(1, 3, 4))).toBeNull();
});

test("the order goes on after the highest", () => {
  expect(orderAfter([])).toBe(1);
  expect(orderAfter([{ ScreenGroupOrder: 7 }, { ScreenGroupOrder: 2 }] as never)).toBe(8);
});

test("what is sent: numbers as numbers, and an empty age from the birth date", () => {
  const draft = { ...draftOf({ ScreenGroupOrder: 2 }), Birthdate: "2018-01-12" };
  expect(bodyOf({ Birthdate: "2018-01-12" }, draft, "2027-01-12")).toEqual({ Birthdate: "2018-01-12", Age: 9 });
  expect(bodyOf({ Birthdate: "2018-01-12" }, { ...draft, Age: "7" }, "2027-01-12")).toEqual({
    Birthdate: "2018-01-12",
  });
  expect(bodyOf({ Age: "", HasCaries: "Yes" }, { ...draft, Birthdate: null }, "2027-01-12")).toEqual({
    HasCaries: "Yes",
    Age: 0,
  });
  expect(bodyOf({ ScreenGroupOrder: "3" }, draft, "2027-01-12")).toEqual({ ScreenGroupOrder: 3 });
});

test("what can't be saved", () => {
  const faults = faultsOf(
    { ...draftOf({}), ScreenGroupOrder: "x", Age: "300", Birthdate: "2027-01-13", Comments: "a".repeat(256) },
    "2027-01-12",
  );
  expect(Object.values(faults).every(Boolean)).toBe(true);
  expect(Object.values(faultsOf(draftOf({}), "2027-01-12")).some(Boolean)).toBe(false);
});
