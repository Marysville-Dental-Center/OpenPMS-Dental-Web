// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import type { Choices } from "./choices";
import { missingFor } from "./missing";

const today = "2027-01-11";
const says = (
  Report: string,
  choices: Partial<Choices> = {},
  prefs: Record<string, string> = {},
  days?: readonly [string, string],
) =>
  missingFor(
    { Report },
    { options: {}, ...choices },
    days ? { DateFrom: days[0], DateTo: days[1] } : {},
    Object.entries(prefs).map(([PrefName, ValueString]) => ({ PrefNum: 1, PrefName, ValueString, Comments: "" })),
    today,
  );

test("a report that needs a word or a choice says so first", () => {
  expect(says("PatientNotes", { text: " " })).toMatch(/words/);
  expect(says("PatientNotes", { text: "gate" })).toBeUndefined();
  expect(says("Capitation")).toMatch(/carrier/);
  expect(says("Capitation", { text: "Example" })).toBeUndefined();
  expect(says("ProcedureCodes")).toMatch(/fee schedule/);
  expect(says("ProcedureCodes", { options: { FeeSchedNum: 53 } })).toBeUndefined();
  expect(says("RawPopulationData", { options: { BrokenAdjTypes: [] } })).toMatch(/adjustment types/);
  expect(says("ProductionIncome")).toBeUndefined();
});

test("broken appointments want types only where they are counted by adjustments and the practice has set none", () => {
  const byAdjustment = { BrokenApptAdjustment: "1", BrokenApptProcedure: "0" };
  expect(says("BrokenAppointments")).toBeUndefined();
  expect(says("BrokenAppointments", {}, byAdjustment)).toMatch(/adjustment types/);
  expect(says("BrokenAppointments", {}, { ...byAdjustment, BrokenApptProcedure: "1" })).toBeUndefined();
  expect(says("BrokenAppointments", {}, { ...byAdjustment, BrokenAppointmentAdjustmentType: "12" })).toBeUndefined();
  expect(says("BrokenAppointments", { options: { CountedBy: "AptStatus" } }, byAdjustment)).toBeUndefined();
  expect(says("BrokenAppointments", { options: { CountedBy: "Adjustments" } })).toMatch(/adjustment types/);
  expect(says("BrokenAppointments", { options: { CountedBy: "Adjustments", AdjTypes: [5] } })).toBeUndefined();
});

test("choices that don't go together", () => {
  expect(says("InsuranceAging", { options: { Carrier: "Example" } })).toMatch(/outstanding/);
  expect(says("InsuranceAging", { options: { Carrier: "Example", OutstandingClaims: true } })).toBeUndefined();
  expect(says("AgingAR", { options: { ExcludeIncomeTransfers: true } })).toBeUndefined();
  expect(says("AgingAR", { options: { ExcludeIncomeTransfers: true, ByFamily: false } })).toMatch(/family/);
  expect(says("TreatmentFinder", { options: { ProcCodeTo: "EX009" } })).toMatch(/begin/);
});

test("days that a report doesn't take", () => {
  expect(says("Birthdays", {}, {}, ["2026-12-15", "2027-12-14"])).toBeUndefined();
  expect(says("Birthdays", {}, {}, ["2026-12-15", "2027-12-15"])).toMatch(/1 year/);
  expect(says("NetProductionDetail", {}, {}, [today, today])).toBeUndefined();
  expect(says("NetProductionDetail", {}, {}, ["2027-01-01", today])).toMatch(/today/);
  expect(says("NetProductionDetail", {}, {}, ["2027-01-01", "2027-01-10"])).toBeUndefined();
  expect(
    says("NetProductionDetail", {}, { NetProdDetailUseSnapshotToday: "1" }, ["2027-01-01", today]),
  ).toBeUndefined();
  const detailed = { options: { IsDetailed: true } };
  expect(says("ProviderPayroll", detailed, {}, ["2027-01-01", today])).toMatch(/today/);
  expect(says("ProviderPayroll", {}, {}, ["2027-01-01", today])).toBeUndefined();
  expect(says("ProviderPayroll", detailed, { ProviderPayrollAllowToday: "1" }, ["2027-01-01", today])).toBeUndefined();
});
