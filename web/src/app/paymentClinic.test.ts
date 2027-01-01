// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { startsIn } from "./clinicHere";
import type { Lists } from "./lists";
import { paymentClinicOf } from "./paymentClinic";

const practice = (setting: string, hasClinics = true) =>
  ({
    Prefs: [
      { PrefName: "EasyNoClinics", ValueString: hasClinics ? "0" : "1" },
      { PrefName: "PaymentClinicSetting", ValueString: setting },
    ],
  }) as unknown as Lists<"Prefs">;

// The setting, the clinic one works in, the patient's, and the one that it is booked to.
test.each([
  ["0", 7, 5, 7],
  ["0", 0, 5, 0],
  ["0", 7, 0, 7],
  ["1", 7, 5, 5],
  ["1", 0, 5, 5],
  ["1", 7, 0, 0],
  ["2", 7, 5, 7],
  ["2", 0, 5, 5],
  ["2", 7, 0, 7],
  ["2", 0, 0, 0],
])("setting %s, working in %i, a patient of %i: the payment is of %i", (setting, here, ClinicNum, booked) => {
  expect(paymentClinicOf(practice(setting), here, { ClinicNum })).toBe(booked);
});

test.each(["0", "1", "2"])(
  "without clinics it is none, also for a patient who still has one: setting %s",
  (setting) => {
    expect(paymentClinicOf(practice(setting, false), 0, { ClinicNum: 5 })).toBe(0);
  },
);

test.each([
  ["0", 3],
  ["1", 5],
  ["2", 3],
])("who is kept to some clinics works in one of them, never at the headquarters: setting %s, %i", (setting, booked) => {
  const own = { IsRestricted: true, ClinicNums: [3, 4], DefaultClinicNum: null };
  const here = startsIn(own, [3, 4], { of: "User", clinic: 0 });
  expect(paymentClinicOf(practice(setting), here, { ClinicNum: 5 })).toBe(booked);
});

test("a patient without a clinic has none, and while the clinic one works in isn't known, nothing is said that goes by it", () => {
  expect(paymentClinicOf(practice("1"), 7, { ClinicNum: null })).toBe(0);
  expect(paymentClinicOf(practice("0"), undefined, { ClinicNum: 5 })).toBeUndefined();
  expect(paymentClinicOf(practice("2"), undefined, { ClinicNum: 5 })).toBeUndefined();
  expect(paymentClinicOf(practice("1"), undefined, { ClinicNum: 5 })).toBe(5);
});
