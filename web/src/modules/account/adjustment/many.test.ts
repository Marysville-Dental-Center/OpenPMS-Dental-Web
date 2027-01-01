// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { type Charge, type Entry, entryFault, itemsFor, manyBody, procedureRows, updated } from "./many";

const charge = (ProcNum: number, AmountOriginal: number, LeftAttached: number, more = {}): Charge =>
  ({
    Type: "Procedure",
    ProcNum,
    PatNum: 912,
    Date: "2026-09-15",
    ProvNum: 91,
    ClinicNum: 5,
    AmountOriginal,
    AmountAvailable: LeftAttached,
    LeftAttached,
    Left: LeftAttached,
    Splits: [],
    OnPlans: [],
    Procedure: { ProcStatus: "C", CodeNum: 1, ToothNum: "19", IsOrthoLinked: false },
    ...more,
  }) as never;
const type = (ItemValue: string) => ({ DefNum: 2, Category: "AdjTypes", ItemName: "Made-up", ItemValue }) as never;
const entry = (more: Partial<Entry> = {}): Entry => ({
  type: type("-"),
  way: "fixed",
  amount: 1000,
  percent: "",
  day: "2027-01-01",
  ProvNum: 0,
  ClinicNum: 0,
  note: "",
  ...more,
});
const charges = [charge(1, 100, 80), charge(2, 50, 0), charge(3, 40, -5)];
const rows = (credits: "All" | "Allocated" | "None" = "Allocated", items = [] as never[], always: number[] = []) =>
  procedureRows(charges, { PatNum: 912, credits, items, always });
const how = { items: [], patient: { ProvNum: 90, ClinicNum: 4 }, asksOver: true };
const amounts = (of: Entry, chosen = rows("None")) =>
  itemsFor(of, chosen, { ...how, asksOver: false }).added.map((one) => one.amount);

test("which procedures show", () => {
  expect(rows().map((one) => one.ProcNum)).toEqual([1, 3]);
  expect(rows("None").map((one) => one.ProcNum)).toEqual([1, 2, 3]);
  expect(rows("Allocated", [], [2]).map((one) => one.ProcNum)).toEqual([1, 2, 3]);
});

test("an amount, a percent of the fee, and a percent of what is left with what was added before", () => {
  expect(amounts(entry())).toEqual([-1000, -1000, -1000]);
  expect(amounts(entry({ type: type("+"), way: "fee", percent: "12.5" }))).toEqual([1250, 625, 500]);
  const first = itemsFor(entry(), [rows()[0] as never], how).added;
  const after = procedureRows(charges, { PatNum: 912, credits: "Allocated", items: first, always: [] });
  expect(after[0]).toMatchObject({ before: 8000, after: 7000 });
  expect(amounts(entry({ way: "remaining", percent: "50" }), [after[0] as never])).toEqual([-3500]);
});

test("more than is left is asked about, and a percent of less than nothing makes none", () => {
  const made = itemsFor(entry({ amount: 9000 }), rows(), how);
  expect(made.added).toEqual([]);
  expect(made.over.map((one) => one.ProcNum)).toEqual([1, 3]);
  const nothing = itemsFor(entry({ way: "remaining", percent: "10" }), [rows()[1] as never], how);
  expect(nothing).toEqual({ added: [], over: [], nothingLeft: true });
});

test("the provider and the clinic are the procedure's, or else the patient's", () => {
  const [one] = itemsFor(entry(), [rows()[0] as never], how).added;
  expect(one).toMatchObject({ ProvNum: 91, ClinicNum: 5, procDay: "2026-09-15" });
  const loose = itemsFor(entry(), [], how).added;
  expect(loose[0]).toMatchObject({ ProcNum: null, ProvNum: 90, ClinicNum: 4 });
  expect(manyBody(912, loose, "None")).toEqual({
    PatNum: 912,
    Items: [
      {
        PatNum: 912,
        AdjDate: "2027-01-01",
        AdjAmt: -10,
        AdjType: 2,
        ProvNum: 90,
        ClinicNum: 4,
        AdjNote: "",
        ProcNum: null,
      },
    ],
    CountCredits: "Allocated",
  });
});

test("what is missing, in the order of the Windows app", () => {
  const prefs = (value: string) => [{ PrefName: "RigorousAdjustments", ValueString: value }] as never;
  const fault = (of: Partial<Entry>, chosen = rows(), rigorous = "1") =>
    entryFault(entry(of), chosen, { today: "2027-01-01", prefs: prefs(rigorous) });
  expect(fault({}, [], "0")).toBe("You must select a procedure to add the adjustment to.");
  expect(fault({ way: "fee", percent: "5" }, [])).toBe("You must select a procedure to add the adjustment to.");
  expect(fault({ type: undefined })).toBe("Please pick an adjustment type.");
  expect(fault({ day: "2027-01-02" })).toBe("Adjustments cannot be made for future dates.");
  expect(fault({ amount: null })).toBe("Please enter a valid amount.");
  const ortho = charge(4, 10, 10, { Procedure: { ProcStatus: "C", IsOrthoLinked: true } });
  const linked = procedureRows([ortho], { PatNum: 912, credits: "None", items: [], always: [] });
  expect(fault({}, linked)).toMatch(/attached to an ortho case/);
  expect(fault({}, [])).toBeUndefined();
});

test("Update changes only the chosen ones; a percent goes by what the ones before it have left", () => {
  const two = itemsFor(entry(), [rows()[0] as never], how).added;
  const more = itemsFor(entry({ amount: 500 }), [rows()[0] as never], { ...how, items: two }).added;
  const loose = itemsFor(entry({ amount: 300 }), [], { ...how, items: [...two, ...more] }).added;
  const items = [...two, ...more, ...loose];
  const table = procedureRows(charges, { PatNum: 912, credits: "Allocated", items, always: [] });
  const with_ = (of: Partial<Entry>, keys: number[], onlyZero = false) =>
    updated(entry(of), new Set(keys), { items, table, patient: how.patient, onlyZero });
  const [one, other, third] = items.map(({ key }) => key) as [number, number, number];
  const half = with_({ way: "remaining", percent: "50", note: "Half" }, [other, third]);
  // 80 less 10 is 70. The one that is on no procedure has nothing to take a percent of.
  expect(half.items.map(({ amount, note }) => [amount, note])).toEqual([
    [-1000, ""],
    [-3500, "Half"],
    [-300, ""],
  ]);
  const fixed = with_({ amount: 200, type: type("+"), ProvNum: 7 }, [one, third]);
  expect(fixed.items.map(({ amount, ProvNum, ProcNum }) => [amount, ProvNum, ProcNum])).toEqual([
    [200, 7, 1],
    [-500, 91, 1],
    [200, 7, null],
  ]);
  expect(with_({ amount: 200 }, [one], true)).toEqual({ items, isHeld: true });
});
