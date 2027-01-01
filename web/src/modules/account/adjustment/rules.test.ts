// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, test } from "vitest";
import type { Blocked } from "../../../ui/Button";
import {
  amountOf,
  bodyOf,
  changesOf,
  type Draft,
  defaultPercent,
  draftOf,
  excludedTypes,
  faultsOf,
  isDenied,
  newDraft,
  percentOf,
  type Rows,
  readPercent,
  signed,
  typesOf,
  type Window,
  worksIn,
} from "./rules";
import { choicesOf } from "./SelectProcedure";

const def = (DefNum: number, ItemValue: string, more = {}) =>
  ({
    DefNum,
    ItemValue,
    Category: "AdjTypes",
    ItemName: `Type ${DefNum}`,
    ItemOrder: DefNum,
    IsHidden: false,
    Supp: "",
    ...more,
  }) as never;
const defs = [def(1, "+"), def(2, "-"), def(3, "-", { IsHidden: true }), def(4, "dp"), def(5, "-", { ItemOrder: 0 })];
const less = { ItemValue: "-" };
const more = { ItemValue: "+" };
const draft = (changes: Partial<Draft> = {}): Draft => ({
  day: "2027-01-12",
  type: 2,
  isPercent: false,
  amount: 1000,
  percent: "",
  ProvNum: 91,
  ClinicNum: null,
  ProcNum: 7,
  procDay: "2027-01-12",
  note: "",
  source: null,
  ...changes,
});
const prefs = (values: Record<string, string>) =>
  Object.entries(values).map(([PrefName, ValueString]) => ({ PrefName, ValueString })) as never;

describe("types", () => {
  const all = { isDenied: () => false, excluded: new Set<number>(), onlyExcluded: false, stored: null };
  const numbers = (given = {}) => {
    const { add, subtract } = typesOf(defs, { ...all, ...given });
    return [add, subtract].map((list) => list.map((one) => one.DefNum));
  };
  test("in two lists, in the practice's order, without hidden ones and those of a discount plan", () => {
    expect(numbers()).toEqual([[1], [5, 2]]);
  });
  test("the type of a stored one stays although it was hidden since", () => {
    expect(numbers({ stored: 3 })).toEqual([[1], [5, 2, 3]]);
    expect(numbers({ stored: 3, isDenied: (type: number) => type === 3 })).toEqual([[1], [5, 2]]);
  });
  test("those that the collection agency doesn't hear of, or only the others", () => {
    const excluded = new Set([2]);
    expect(numbers({ excluded, onlyExcluded: true })).toEqual([[], [2]]);
    expect(numbers({ excluded })).toEqual([[1], [5]]);
  });
  test("denied only when every group denies it, or all types", () => {
    const rows = [
      { PermType: "AdjustmentTypeDeny", UserGroupNum: 1, FKey: 2 },
      { PermType: "AdjustmentTypeDeny", UserGroupNum: 2, FKey: 0 },
      { PermType: "Setup", UserGroupNum: 3, FKey: 0 },
    ] as never;
    expect(isDenied(2, [1], rows)).toBe(true);
    expect(isDenied(5, [1], rows)).toBe(false);
    expect(isDenied(2, [1, 2], rows)).toBe(true);
    expect(isDenied(2, [1, 3], rows)).toBe(false);
    expect(isDenied(2, [], rows)).toBe(false);
  });
  test("what the agency doesn't hear of goes by the guarantor's clinic, or else by the practice", () => {
    const property = (ClinicNum: number, PropertyValue: string) => ({
      ProgramNum: 9,
      PropertyDesc: "SyncExcludeNegAdjType",
      ClinicNum,
      PropertyValue,
    });
    const rows = (Enabled: boolean, EasyNoClinics = "0") =>
      ({
        Programs: [{ ProgramNum: 9, ProgName: "Transworld", Enabled }],
        ProgramProperties: [property(0, "2"), property(4, "5"), property(0, "0")],
        Prefs: prefs({ EasyNoClinics }),
      }) as never;
    expect([...excludedTypes(rows(true), 4)]).toEqual([5]);
    expect([...excludedTypes(rows(true), 6)]).toEqual([2]);
    expect([...excludedTypes(rows(true, "1"), 4)]).toEqual([2]);
    expect([...excludedTypes(rows(false), 4)]).toEqual([]);
  });
});

describe("the amount", () => {
  test("a percent is 0 to 1000, with at most two decimals", () => {
    expect(["12.5", "12.50 %", "1,000", ".5", "0"].map(readPercent)).toEqual([1250, 1250, 100_000, 50, 0]);
    expect(["", "%", "1000.01", "12.555", "-5", "ten"].map(readPercent)).toEqual([null, null, null, null, null, null]);
  });
  test("of the fee to the cent, and half a cent goes up", () => {
    expect(percentOf(32_000, 1000)).toBe(3200);
    expect(percentOf(1, 5000)).toBe(1);
    expect(percentOf(9_999, 3333)).toBe(3333);
    expect(amountOf(draft({ isPercent: true, percent: "10" }), 6425)).toBe(643);
    expect(amountOf(draft({ isPercent: true, percent: "10" }), null)).toBe(null);
  });
  test("a type's own percent, as it is stored", () => {
    expect(["12.50", "90", "", "x", "1001"].map((Supp) => defaultPercent({ Supp }))).toEqual([
      "12.5",
      "90",
      null,
      null,
      null,
    ]);
  });
  test("less with a type that subtracts, and never a nothing with a sign", () => {
    expect([signed(1000, less), signed(1000, more), signed(1000, { ItemValue: "dp" })]).toEqual([-1000, 1000, -1000]);
    expect(Object.is(signed(0, less), 0)).toBe(true);
  });
});

describe("what goes to the API", () => {
  const window = {
    Patients: [{ PatNum: 1, PriProv: 91, ClinicNum: 4 }],
    Procedure: { ProvNum: 92, ClinicNum: 5 },
  } as unknown as Window;
  test("a new one begins today with the procedure's provider and clinic, else the patient's, and what the opener knows goes before", () => {
    expect(newDraft({ PatNum: 1 }, window, "2027-01-12")).toMatchObject({
      day: "2027-01-12",
      ProvNum: 91,
      ClinicNum: 4,
      type: null,
    });
    expect(newDraft({ PatNum: 1, ProcNum: 7 }, window, "2027-01-12")).toMatchObject({
      ProvNum: 92,
      ClinicNum: 5,
      ProcNum: 7,
    });
    expect(newDraft({ PatNum: 1, ProvNum: 93, ClinicNum: 6, AdjType: 2 }, window, "2027-01-12")).toMatchObject({
      ProvNum: 93,
      ClinicNum: 6,
      type: 2,
    });
  });
  test("a new one with its sign; the procedure's date is the server's, and the percent goes along", () => {
    const body = bodyOf(1, draft({ isPercent: true, percent: "12.5" }), 10_000, less);
    expect(body).toMatchObject({ PatNum: 1, AdjAmt: -12.5, AdjType: 2, ProcNum: 7, PercentOfFee: 12.5 });
    expect(body).not.toHaveProperty("ProcDate");
    expect(body).not.toHaveProperty("IsFromCollections");
    const alone = bodyOf(1, draft({ ProcNum: null, source: "Agency" }), null, more);
    expect(alone).toMatchObject({ AdjAmt: 10, ProcNum: null, ProcDate: "2027-01-12", IsFromCollections: true });
  });
  test("of a stored one only what differs, and nothing when nothing does", () => {
    const before = draftOf(
      { AdjDate: "2027-01-12", AdjAmt: -10, AdjType: 2, ProvNum: 91, ProcNum: 7, AdjNote: "a" },
      defs,
    );
    expect(before.amount).toBe(1000);
    const same = { before: less, now: less };
    expect(changesOf(before, before, null, same)).toBe(null);
    expect(changesOf(before, { ...before, note: "b" }, null, same)).toEqual({ AdjNote: "b" });
    // Another type turns the sign.
    expect(changesOf(before, { ...before, type: 1 }, null, { before: less, now: more })).toEqual({
      AdjType: 1,
      AdjAmt: 10,
    });
    expect(changesOf(before, { ...before, ProcNum: null }, null, same)).toEqual({ ProcNum: null });
  });
});

describe("what is missing", () => {
  const faults = (
    changes: Partial<Draft>,
    { values = {}, isNew = true, asksSource = false, blocked = {} as Blocked, zero = false } = {},
  ) =>
    faultsOf(draft(changes), {
      fee: 10_000,
      today: "2027-01-12",
      prefs: prefs({ RigorousAdjustments: "1", ...values }),
      isNew,
      asksSource,
      missing: () => blocked,
      may: () => zero,
    });
  test("nothing, when all is there", () => {
    expect(faults({})).toEqual({});
  });
  test("amount, type, and a procedure where the practice wants one", () => {
    expect(faults({ amount: null, type: null })).toEqual({
      amount: "Please enter an amount.",
      type: "Please select a type first.",
    });
    expect(faults({ isPercent: true, percent: "2000" }).amount).toMatch(/^Percent must be from 0 to 1000/);
    expect(faults({ ProcNum: null })).toEqual({});
    expect(faults({ ProcNum: null }, { values: { RigorousAdjustments: "0" } })).toEqual({
      procedure: "You must attach a procedure to the adjustment.",
    });
  });
  test("a later date only where the practice allows it", () => {
    expect(faults({ day: "2027-01-13" }).day).toBe("Adjustment date can not be in the future.");
    expect(faults({ day: "2027-01-13" }, { values: { FutureTransDatesAllowed: "1" } })).toEqual({});
  });
  test("who may only enter nothing hears it at the amount, and an older date at the date", () => {
    const blocked = { needs: "Adjustment Create" };
    expect(faults({}, { blocked, zero: true })).toEqual({
      amount: "Amount has to be 0.00 due to security permission.",
    });
    expect(faults({ amount: 0 }, { blocked, zero: true })).toEqual({});
    expect(faults({}, { blocked: { why: "Only newer." } })).toEqual({ day: "Only newer." });
    expect(faults({}, { isNew: false, blocked: { why: "Only newer." } })).toEqual({ day: "Only newer." });
  });
  test("where the money came from, when it is asked", () => {
    expect(faults({}, { asksSource: true })).toEqual({ source: "Please choose one." });
    expect(faults({ source: "Office" }, { asksSource: true })).toEqual({});
  });
});

test("who works in a clinic", () => {
  const rows = {
    Prefs: prefs({ EasyNoClinics: "0" }),
    ProviderClinicLinks: [{ ProvNum: 1, ClinicNum: 4 }],
    Userods: [{ UserNum: 8, ProvNum: 2 }],
    UserClinics: [{ UserNum: 8, ClinicNum: 5 }],
  } as unknown as Rows;
  const inClinic = (ClinicNum: number) => [1, 2, 3].filter((ProvNum) => worksIn(ClinicNum, ProvNum, rows));
  expect(inClinic(4)).toEqual([1, 3]);
  expect(inClinic(5)).toEqual([2, 3]);
  expect([1, 2, 3].filter((one) => worksIn(9, one, { ...rows, Prefs: prefs({ EasyNoClinics: "1" }) }))).toEqual([
    1, 2, 3,
  ]);
});

test("completed work of the patient can be chosen; where credits count only what has something left", () => {
  const charge = (ProcNum: number, LeftAttached: number, Left: number, changes = {}) => ({
    Type: "Procedure",
    ProcNum,
    PatNum: 1,
    AmountOriginal: 100,
    LeftAttached,
    Left,
    Procedure: { ProcStatus: "C" },
    ...changes,
  });
  const charges = [
    charge(1, 50, 0),
    charge(2, 0, 0),
    charge(3, 100, 100),
    charge(4, 100, 100, { PatNum: 2 }),
    charge(5, 100, 100, { Procedure: { ProcStatus: "TP" } }),
    charge(6, 100, 100, { Type: "Adjustment" }),
  ] as never;
  const numbers = (credits: "Allocated" | "All" | "None") => choicesOf(charges, 1, credits).map((one) => one.ProcNum);
  expect(numbers("Allocated")).toEqual([1, 3]);
  expect(numbers("All")).toEqual([3]);
  expect(numbers("None")).toEqual([1, 2, 3]);
});
