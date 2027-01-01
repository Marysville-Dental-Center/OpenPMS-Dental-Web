// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { type Definition, fromAddress, isLeftOut, requestOf, toAddress } from "./choices";
import { definitionList } from "./made-up/runs.mjs";
import { type Opening, openings, takesPeriod } from "./opens";

const today = "2027-01-11"; // a Monday
const of = (name: string): Definition => {
  const found = definitionList().Items.find(({ Report }) => Report === name);
  if (!found) throw new Error(name);
  return found;
};
const opening = (slug: string): Opening => openings[slug] as Opening;
const income = of("ProductionIncome");

test("what is chosen comes back from the address, and nothing that makes no sense", () => {
  const choices = {
    range: { from: "2026-12-01", to: "2026-12-31" },
    asOf: undefined,
    clinics: [0, 3],
    provs: [7],
    options: { View: "Annual", IncludeUnearned: false },
  };
  const address = toAddress(income, choices);
  expect(address).toMatchObject({ from: "2026-12-01", clinics: "0,3", providers: "7", IncludeUnearned: "false" });
  expect(fromAddress(income, address)).toEqual(choices);
  expect(
    fromAddress(income, { View: "Hourly", IncludeUnearned: "maybe", clinics: "1;drop", from: "x", Other: "1" }),
  ).toEqual({ options: {} });
});

test("no text goes into the address, for it can be a name", () => {
  const notes = of("PatientNotes");
  expect(Object.values(toAddress(notes, { text: "Mockup", options: {} })).filter(Boolean)).toEqual([]);
  const withText: Definition = {
    ...income,
    Options: [{ ...(income.Options[0] as Definition["Options"][number]), Name: "Carrier", Kind: "Text" }],
  };
  expect(toAddress(withText, { options: { Carrier: "Example" } }).Carrier).toBeUndefined();
  expect(fromAddress(withText, { Carrier: "Example" }).options).toEqual({});
});

test("what isn't chosen is left out, so that the report's own default counts", () => {
  expect(requestOf(of("Payments"), opening("payments"), { options: {} }, today)).toEqual({});
  expect(
    requestOf(
      of("Payments"),
      opening("payments"),
      { text: "  ", provs: [], clinics: [2], options: { ByPatient: true, PatientPaymentTypes: undefined, X: " " } },
      today,
    ),
  ).toEqual({ ClinicNums: [2], Options: { ByPatient: true } });
  expect(requestOf(of("AgingAR"), opening("aging"), { asOf: "2026-12-31", options: {} }, today)).toEqual({
    AsOf: "2026-12-31",
  });
});

test("a report without days of its own begins with today, or with what is usual for it", () => {
  const slug = opening("production-and-income");
  expect(requestOf(income, slug, { options: {} }, today)).toEqual({ DateFrom: today, DateTo: today });
  const period = { from: "2027-01-03", to: "2027-01-16" };
  expect(requestOf(income, slug, { options: {} }, today, period)).toEqual({
    DateFrom: "2027-01-03",
    DateTo: "2027-01-16",
  });
});

test("an entry of the menu has its own days and view, and takes no other choice", () => {
  const choices = { range: { from: "2020-01-01", to: "2020-01-31" }, provs: [3], options: { View: "Annual" } };
  const asked = (slug: string, day = today) => requestOf(income, opening(slug), choices, day);
  expect(asked("today")).toEqual({ DateFrom: today, DateTo: today, Options: { View: "Daily" } });
  // On a Monday it is Friday
  expect(asked("yesterday")).toMatchObject({ DateFrom: "2027-01-08", DateTo: "2027-01-08" });
  expect(asked("yesterday", "2027-01-12")).toMatchObject({ DateFrom: "2027-01-11" });
  expect(asked("last-month")).toEqual({
    DateFrom: "2026-12-01",
    DateTo: "2026-12-31",
    Options: { View: "Monthly" },
  });
  expect(asked("this-year")).toMatchObject({ DateTo: "2027-12-31", Options: { View: "Annual" } });
  expect(["today", "birthdays", "payments", undefined].map(takesPeriod)).toEqual([false, false, true, true]);
});

test("with another view a question of Unearned Income isn't asked, since the API refuses it", () => {
  const unearned: Definition = { Report: "UnearnedIncome", Fields: [], Options: [] };
  const choices = { range: { from: "2026-12-01", to: "2026-12-31" }, provs: [7], options: { UnearnedTypes: [3] } };
  const asked = (View?: string) =>
    requestOf(unearned, opening("unearned-income"), { ...choices, options: { ...choices.options, View } }, today);
  expect(asked()).toEqual({});
  expect(asked("Net")).toEqual({ ProvNums: [7], Options: { View: "Net", UnearnedTypes: [3] } });
  expect(asked("LineItems")).toEqual({ DateFrom: "2026-12-01", DateTo: "2026-12-31", Options: { View: "LineItems" } });
});

test("the addresses are asked for where the window asks, and are in the address of the page", () => {
  const of = (Report: string) => ({ Report, Fields: [], Options: [] }) as unknown as Definition;
  const [newPatients, others] = [of("NewPatients"), of("ActivePatients")];
  const without = fromAddress(newPatients, {});
  const all = fromAddress(newPatients, { addresses: "1" });
  expect([without, all].map((one) => isLeftOut(newPatients, one, "City"))).toEqual([true, false]);
  expect(isLeftOut(newPatients, without, "LName")).toBe(false);
  expect(isLeftOut(others, fromAddress(others, {}), "City")).toBe(false);
  expect(toAddress(newPatients, all)).toMatchObject({ addresses: "1" });
  expect(toAddress(others, all)).not.toHaveProperty("addresses");
});
