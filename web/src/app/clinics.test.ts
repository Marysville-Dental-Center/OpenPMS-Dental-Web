// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { clinicsOf } from "./clinics";

const row = (ClinicNum: number, Abbr: string, ItemOrder: number, IsHidden = false) => ({
  ClinicNum,
  Abbr,
  Description: `${Abbr} clinic`,
  ItemOrder,
  IsHidden,
});
const lists = (...Prefs: [string, string][]) =>
  ({
    Clinics: [row(1, "West", 2), row(2, "East", 1), row(3, "Old", 3, true), row(4, "", 4)],
    Prefs: Prefs.map(([PrefName, ValueString]) => ({ PrefName, ValueString })),
  }) as unknown as Parameters<typeof clinicsOf>[0];
const on: [string, string] = ["EasyNoClinics", "0"];
const numbers = (rows: readonly { ClinicNum: number }[]) => rows.map(({ ClinicNum }) => ClinicNum);

test("everybody else chooses among all, in the practice's order, and may choose none", () => {
  const all = clinicsOf(lists(on));
  expect(all).toMatchObject({ isOn: true, isRestricted: false });
  expect(numbers(all.shown)).toEqual([2, 1, 4]);
  expect(all.may(0)).toBe(true);
  expect(all.nameOf(4)).toBe(" clinic");
  expect(all.nameOf(null)).toBe("");
  expect(all.choices()).toContainEqual({ value: 3, text: "Old", isHidden: true });
  expect(numbers(clinicsOf(lists(on, ["ClinicListIsAlphabetical", "1"])).shown)).toEqual([4, 2, 1]);
});

test("somebody who is limited to some chooses among these, and never none", () => {
  const own = clinicsOf(lists(on), { IsRestricted: true, ClinicNums: [1, 3] });
  expect(numbers(own.shown)).toEqual([1]);
  expect([0, null, 1, 2, 3].map(own.may)).toEqual([false, false, true, false, true]);
  // Its name still shows where a record stands in it.
  expect(own.nameOf(2)).toBe("East");
});

test("a record in another clinic keeps it, and only it", () => {
  const own = clinicsOf(lists(on), { IsRestricted: true, ClinicNums: [1] });
  const values = (now?: number | null) => own.choices(now).map(({ value }) => value);
  expect(values()).toEqual([1]);
  expect(values(2)).toEqual([2, 1]);
  expect(values(null)).toEqual([1]);
});

test("a practice without clinics shows nothing about them", () => {
  expect(clinicsOf(lists(["EasyNoClinics", "1"])).isOn).toBe(false);
  expect(clinicsOf(lists()).isOn).toBe(false);
});
