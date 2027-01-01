// SPDX-License-Identifier: AGPL-3.0-or-later
// An ortho case: what one field does to the others, how the fee is spread, and what is sent.
import { expect, test } from "vitest";
import {
  amountOf,
  type CaseFields,
  caseBody,
  caseFault,
  caseFields,
  fromHere,
  hasBegun,
  newCase,
  percentOf,
  portionsOf,
  proceduresOf,
  stepsOf,
  treatmentDays,
  visitsFor,
  type Window,
  withCount,
  withFee,
  withoutProcedures,
  withPart,
  withPortion,
  withTransfer,
  withVisit,
} from "./case";

const done = (ProcNum: number, ProcLinkType: string, Fee: number, ProcDate: string, ProcStatus = "C") => ({
  OrthoProcLinkNum: ProcNum,
  ProcNum,
  ProcLinkType,
  Fee,
  ProcDate,
  ProcStatus,
  CodeNum: 1,
  AptNum: null,
});
const window = {
  PatNum: 1,
  OrthoCase: {
    OrthoCaseNum: 7,
    Fee: 4800,
    FeeInsPrimary: 1500,
    FeeInsSecondary: 0,
    FeePat: 3300,
    BandingDate: "2026-02-12",
    DebondDateExpected: "2028-02-12",
    IsTransfer: false,
    IsActive: true,
  },
  RowETag: '"o1"',
  Schedule: { BandingAmount: 1200, DebondAmount: 480, VisitAmount: 130 },
  Procedures: [
    done(21, "Visit", 130, "2026-04-12"),
    done(20, "Visit", 130, "2026-03-12"),
    done(11, "Banding", 1200, "2026-02-12"),
  ],
  PayPlanNum: null,
  PayPlan: null,
  HasSecondaryInsurance: false,
  Covers: {},
} as unknown as Window;
const stored = caseFields(window);
const procedures = proceduresOf(window, []);

test("what is stored, and what follows from it", () => {
  expect(stored).toMatchObject({ fee: 480_000, visits: 312_000, count: 24, BandingProcNum: 11 });
  expect(hasBegun(procedures)).toBe(true);
  expect(procedures.visits.map(({ ProcNum }) => ProcNum)).toEqual([20, 21]);
  expect(percentOf(stored.visit, stored.fee)).toBe("2.71");
  expect(treatmentDays(stored)).toBe(730);
});

test("what was completed is shared out like the fee, and the patient has what is over", () => {
  expect(portionsOf(stored, procedures, false)).toEqual([
    { name: "Fee", total: 480_000, done: 146_000, left: 334_000 },
    { name: "Patient Portion", total: 330_000, done: 100_375, left: 229_625 },
    { name: "Primary Insurance", total: 150_000, done: 45_625, left: 104_375 },
  ]);
});

test("the steps come to the fee; visits beyond the plan cost nothing more", () => {
  const steps = stepsOf(stored, procedures);
  expect(steps).toHaveLength(26);
  expect(steps.reduce((sum, { amount }) => sum + amount, 0)).toBe(480_000);
  const few = stepsOf({ ...stored, count: 1, visit: 312_000 }, procedures);
  expect(few.map(({ name, amount }) => [name, amount])).toEqual([
    ["Banding", 120_000],
    ["Visit", 312_000],
    ["Visit", 0],
    ["Debond", 48_000],
  ]);
  // The last planned one has the rest.
  expect(stepsOf({ ...stored, visits: 100, visit: 30, count: 4 }, proceduresOf(window, [20, 21]))[4]?.amount).toBe(10);
});

test("a procedure is detached with all after it", () => {
  const steps = stepsOf(stored, procedures);
  expect(fromHere(steps, "visit 1")).toEqual([20, 21]);
  expect(fromHere(steps, "visit 2")).toEqual([21]);
  expect(fromHere(steps, "debond")).toEqual([]);
});

test("the number of visits from the amount", () => {
  expect([visitsFor(312_000, 13_000), visitsFor(100, 30), visitsFor(100, 0), visitsFor(100, 33)]).toEqual([
    24, 4, 0, 4,
  ]);
});

test("one field and the others", () => {
  let now: CaseFields = withFee(newCase(false), 100_000, false);
  expect(now).toMatchObject({ fee: 100_000, primary: null, secondary: 0, patient: null });
  now = withPortion(now, "primary", 40_000, false);
  expect(now.patient).toBe(60_000);
  expect(withPortion(now, "patient", 70_000, false).primary).toBe(30_000);
  expect(withPortion(now, "primary", 200_000, false).patient).toBe(null);
  // With two insurances nobody can tell whose the rest is.
  expect(withPortion(now, "primary", 10_000, true).patient).toBe(60_000);
  now = { ...now, banding: 30_000, debond: 10_000, visits: 60_000 };
  expect(withCount(now, 7)).toMatchObject({ count: 7, visit: 8571 });
  expect(withVisit(now, 5000).count).toBe(12);
  expect(withVisit(now, 70_000).count).toBe(null);
  expect(withPart(withCount(now, 7), "banding", 20_000)).toMatchObject({ banding: 20_000, visit: null, count: null });
  expect(withTransfer({ ...now, BandingProcNum: 5 }, true)).toMatchObject({ banding: 0, BandingProcNum: null });
  expect(amountOf("12.5", 100_000)).toBe(12_500);
  expect([amountOf("x", 100_000), amountOf("101", 100_000), amountOf("", 100_000)]).toEqual([
    undefined,
    undefined,
    undefined,
  ]);
});

test("what has to be right", () => {
  expect(caseFault(stored)).toBeUndefined();
  expect(caseFault({ ...stored, DebondDate: "2026-01-01" })).toContain("earlier than Banding Date");
  expect(caseFault({ ...stored, patient: null })).toBe("All fields must be completed.");
  expect(caseFault({ ...stored, patient: 1 })).toContain("Patient Portion and insurance fees");
  expect(caseFault({ ...stored, debond: 1 })).toContain("Banding, Debond, and All Visits");
  expect(caseFault({ ...stored, count: 0, visit: 0 })).toContain("cannot be zero");
  expect(caseFault({ ...stored, BandingProcNum: null })).toContain("Choose a banding procedure");
});

test("a save has the whole case", () => {
  expect(caseBody(1, window, { ...stored, detached: [21], PayPlanNum: 33 })).toEqual({
    PatNum: 1,
    OrthoCaseNum: 7,
    Fee: 4800,
    FeeInsPrimary: 1500,
    FeeInsSecondary: 0,
    FeePat: 3300,
    BandingDate: "2026-02-12",
    DebondDateExpected: "2028-02-12",
    IsTransfer: false,
    BandingAmount: 1200,
    AllVisitsAmount: 3120,
    VisitAmount: 130,
    DebondAmount: 480,
    BandingProcNum: 11,
    DetachedProcNums: [21],
    PayPlanNum: 33,
  });
  expect(caseBody(1, window, stored, { isClosed: true }).IsClosed).toBe(true);
  expect(caseBody(1, undefined, stored)).not.toHaveProperty("OrthoCaseNum");
  // With a completed debond its day shows, and the expected one is kept.
  const over = {
    ...window,
    OrthoCase: { ...window.OrthoCase, DebondDate: "2027-12-01" },
    Procedures: [...window.Procedures, done(30, "Debond", 480, "2027-12-01")],
  } as unknown as Window;
  expect(caseFields(over).DebondDate).toBe("2027-12-01");
  expect(caseBody(1, over, caseFields(over)).DebondDateExpected).toBe("2028-02-12");
  // Once the debond is detached, the day that was expected shows again, and goes with the save. A visit changes no day.
  const without = withoutProcedures(caseFields(over), [30], over);
  expect(without).toMatchObject({ detached: [30], DebondDate: "2028-02-12" });
  expect(caseBody(1, over, without)).toMatchObject({ DetachedProcNums: [30], DebondDateExpected: "2028-02-12" });
  const typed = { ...stored, DebondDate: "2028-03-01" };
  expect(withoutProcedures(typed, [21], window)).toEqual({ ...typed, detached: [21] });
});
