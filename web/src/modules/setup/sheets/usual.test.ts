// SPDX-License-Identifier: AGPL-3.0-or-later
// Which layout is the usual one: what is sent for the practice and for a clinic.
import { expect, test } from "vitest";
import type { Lists } from "../../../app/lists";
import {
  asPractice,
  choicesOf,
  clinicItems,
  hasChanges,
  metBy,
  practiceItems,
  storedOf,
  usuals,
  valueNow,
} from "./usual";

const lists = {
  Prefs: [
    { PrefName: "SheetsDefaultRx", ValueString: "11" },
    { PrefName: "SheetsDefaultStatement", ValueString: "0" },
  ],
  ClinicPrefs: [
    { ClinicNum: 2, PrefName: "SheetsDefaultRx", ValueString: "12" },
    { ClinicNum: 2, PrefName: "BillingDefaultsNote", ValueString: "other" },
  ],
  SheetDefs: [
    { SheetDefNum: 11, SheetType: "Rx", Description: "Small" },
    { SheetDefNum: 12, SheetType: "Rx", Description: "Large" },
    { SheetDefNum: 13, SheetType: "Consent", Description: "Other kind" },
  ],
} as unknown as Lists<"Prefs" | "ClinicPrefs" | "SheetDefs">;
const stored = storedOf(lists);
const rx = usuals.find(({ name }) => name === "SheetsDefaultRx") as (typeof usuals)[number];

test("only what has changed is sent, with what stood there before", () => {
  expect(practiceItems(stored, { 0: { SheetsDefaultRx: 12, SheetsDefaultStatement: 0 } })).toEqual([
    { PrefName: "SheetsDefaultRx", ValueString: "12", ValueOld: "11" },
  ]);
  expect(practiceItems(stored, { 0: { SheetsDefaultReceipt: 11 } })).toEqual([
    { PrefName: "SheetsDefaultReceipt", ValueString: "11", ValueOld: null },
  ]);
  expect(hasChanges(stored, { 0: { SheetsDefaultRx: 11 }, 2: { SheetsDefaultRx: 12 } })).toBe(false);
});

test("a clinic has none of its own where it is the practice's", () => {
  expect(valueNow(stored, {}, 2, "SheetsDefaultRx")).toBe(12);
  expect(valueNow(stored, {}, 3, "SheetsDefaultRx")).toBeNull();
  const back = [{ PrefName: "SheetsDefaultRx", ValueString: null, ValueOld: "12" }];
  expect(clinicItems(stored, { 2: { SheetsDefaultRx: null } }, 2)).toEqual(back);
  expect(clinicItems(stored, { 2: { SheetsDefaultRx: 11 } }, 2)).toEqual(back);
  expect(clinicItems(stored, { 3: { SheetsDefaultRx: 0 } }, 3)).toEqual([
    { PrefName: "SheetsDefaultRx", ValueString: "0", ValueOld: null },
  ]);
  expect(clinicItems(stored, { 3: { SheetsDefaultRx: 11 } }, 3)).toEqual([]);
});

test("the choices are of its kind, and one that is gone is said", () => {
  const texts = (clinic: number, chosen = {}) =>
    choicesOf(lists, rx, { stored, chosen, clinic }).map(({ text }) => text);
  expect(texts(0)).toEqual(["Built-in", "Large", "Small"]);
  expect(texts(2)).toEqual(["As the practice: Small", "Built-in", "Large", "Small"]);
  expect(choicesOf(lists, rx, { stored, chosen: {}, clinic: 2 })[0]?.value).toBe(asPractice);
  expect(texts(0, { 0: { SheetsDefaultRx: 99 } })).toContain("(missing)");
});

test("what others have stored meanwhile is told where one has chosen too", () => {
  const now = { practice: { ...stored.practice, SheetsDefaultRx: "0" }, clinics: { 2: { SheetsDefaultRx: "13" } } };
  const met = metBy(stored, now, {
    0: { SheetsDefaultRx: 12 },
    2: { SheetsDefaultRx: 0, SheetsDefaultTreatmentPlan: 0 },
  });
  expect(met.map(({ clinic, usual, value }) => [clinic, usual.label, value])).toEqual([
    [0, "Prescriptions", 0],
    [2, "Prescriptions", 13],
  ]);
  expect(metBy(stored, now, {})).toEqual([]);
});
