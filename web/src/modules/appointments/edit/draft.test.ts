// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import {
  bodyOf,
  cellsOf,
  composed,
  type Draft,
  draftOf,
  type EditLists,
  faultsOf,
  ofType,
  type Procedure,
  patternAfter,
  patternOf,
  severalIn,
  sumsOf,
  ticked,
  timeFor,
  withOwn,
} from "./draft";

const lists = (prefs: Record<string, string> = {}) =>
  ({
    Prefs: Object.entries({ AppointmentTimeIncrement: "10", EasyNoClinics: "1", ...prefs }).map(
      ([PrefName, ValueString]) => ({ PrefName, ValueString }),
    ),
    Defs: [{ DefNum: 501, Category: "ApptConfirmed", ItemOrder: 0, ItemName: "Unconfirmed" }],
    Operatories: [
      { OperatoryNum: 1, ProvDentist: 11, ProvHygienist: null, IsHygiene: false, ClinicNum: 3 },
      { OperatoryNum: 2, ProvDentist: null, ProvHygienist: 12, IsHygiene: true, ClinicNum: null },
    ],
    Providers: [
      { ProvNum: 11, IsSecondary: false },
      { ProvNum: 12, IsSecondary: true },
    ],
    ProcedureCodes: [
      { CodeNum: 1, ProcCode: "EX001", ProcTime: "/XX/", IsHygiene: false },
      { CodeNum: 2, ProcCode: "EX002", ProcTime: "/X/", IsHygiene: true },
    ],
    ProcCodeNotes: [{ CodeNum: 2, ProvNum: 12, ProcTime: "XXX" }],
  }) as unknown as EditLists;
const procedure = (ProcNum: number, CodeNum: number, more: Partial<Procedure> = {}) =>
  ({ ProcNum, CodeNum, ProcFee: 100.1, ProcStatus: "TP", PatientPortion: 30.05, ...more }) as Procedure;
const draft = (more: Partial<Draft> = {}): Draft => ({ ...draftOf({}, []), ProvNum: 11, Pattern: "XX", ...more });
const patient = { PriProv: 21, SecProv: 22, ClinicNum: 5, AskToArriveEarly: 15, IsNewPatient: true };

test("only what was changed goes out, times with their day, and nobody is 0", () => {
  const at = (minutes: number) => `2027-01-12T${minutes}`;
  expect(bodyOf({ ProvHyg: null, isAsap: true, arrived: 540, seated: null, procedures: "1" }, at)).toEqual({
    ProvHyg: 0,
    Priority: "ASAP",
    DateTimeArrived: "2027-01-12T540",
    DateTimeSeated: null,
  });
});

test("a new one has whoever works at its place, and without a place the patient's own", () => {
  const spot = { day: "2027-01-12", minutes: 540, operatory: 1 };
  expect(composed(patient, spot, [], lists())).toMatchObject({
    AptStatus: "Scheduled",
    Confirmed: 501,
    ProvNum: 11,
    ProvHyg: 22,
    IsHygiene: false,
    ClinicNum: 3,
    IsNewPatient: true,
    askedToArrive: 525,
    Pattern: "//////",
  });
  // Only the operatory counts for the second provider, where the practice has it so.
  expect(composed(patient, spot, [], lists({ ApptSecondaryProviderConsiderOpOnly: "1" })).ProvHyg).toBeNull();
  expect(composed(patient, { ...spot, operatory: 2 }, [], lists())).toMatchObject({
    ProvNum: 21,
    ProvHyg: 12,
    IsHygiene: true,
    ClinicNum: 5,
  });
  expect(composed(patient, null, [], lists())).toMatchObject({
    AptStatus: "UnschedList",
    ProvNum: 21,
    askedToArrive: null,
  });
});

test("the length follows from what is ticked and by whom, until the time is locked", () => {
  const all = [procedure(7, 1), procedure(8, 2)];
  const on = draft({ procedures: "7,8", ProvHyg: 12 });
  const may = { mayResize: true };
  expect(patternAfter(on, all, lists(), 10, may)).toBe("//XXXXXXXXXX//");
  expect(patternAfter({ ...on, TimeLocked: true }, all, lists(), 10, may)).toBeNull();
  expect(patternAfter({ ...on, TimeLocked: true }, all, lists(), 10, { ...may, isForced: true })).not.toBeNull();
  expect(patternAfter(on, all, lists(), 10, { mayResize: false, isForced: true })).toBeNull();
});

test("a box takes along what hangs on it, and the sums are those of what is ticked", () => {
  const all = [
    procedure(7, 1),
    procedure(8, 1, { ProcNumLab: 7, PatientPortion: -50 }),
    procedure(9, 2, { UnitQty: 2 }),
  ];
  expect(ticked("9", all, 8, true)).toBe("7,8,9");
  expect(ticked("7,8,9", all, 7, false)).toBe("9");
  expect(sumsOf(all, new Set([7, 9]))).toEqual({ fee: 300.3, portion: 60.1 });
  // What the insurance pays too much on one is no money back.
  expect(sumsOf(all, new Set([8])).portion).toBe(0);
});

test("a type takes the patient's own procedures first, names what is missing and what it lets go", () => {
  const type = { CodeStr: "EX001,EX001,EX002" } as Parameters<typeof ofType>[0];
  const codes = lists().ProcedureCodes;
  const all = [
    procedure(7, 1, { AptNum: 99 }),
    procedure(8, 1),
    procedure(9, 2, { PlannedAptNum: 98 }),
    procedure(10, 3),
  ];
  expect(ofType(type, draft({ procedures: "10" }), all, 55, codes)).toEqual({
    on: "8",
    missing: [1, 2],
    isDetaching: true,
  });
  // One that is ticked already stays, wherever else it is.
  expect(ofType(type, draft({ procedures: "7" }), all, 55, codes)?.on).toBe("7,8");
  expect(ofType({ ...type, CodeStr: "" }, draft(), all, 55, codes)).toBeNull();
});

test("what is refused before it is sent", () => {
  const before = draft();
  const { Prefs } = lists({ ApptsRequireProc: "1" });
  expect(faultsOf(draft({ ProvNum: null }), before, 540, Prefs)).toMatchObject({
    ProvNum: "Please select a provider.",
    procedures: "At least one procedure must be attached to the appointment.",
  });
  expect(faultsOf(draft({ AptStatus: "PtNote" }), before, 540, Prefs).procedures).toBeNull();
  expect(faultsOf(draft({ procedures: "1", Pattern: "X".repeat(13) }), before, 23 * 60, Prefs).Pattern).toMatch(
    /different days/,
  );
  expect(faultsOf(draft({ procedures: "1", Pattern: "X".repeat(12) }), before, 23 * 60, Prefs).Pattern).toBeNull();
});

test("a status that stands for arriving fills in its time once", () => {
  const { Prefs } = lists({ AppointmentTimeArrivedTrigger: "502" });
  expect(timeFor(502, draft(), Prefs, 545)).toEqual({ arrived: 545 });
  expect(timeFor(502, draft({ arrived: 530 }), Prefs, 545)).toEqual({});
  expect(timeFor(501, draft(), Prefs, 545)).toEqual({});
});

test("the cells of the time bar are the practice's steps", () => {
  expect(cellsOf("XX//X", 10)).toEqual([true, false, true]);
  expect(patternOf([true, false], 15)).toBe("XXX///");
});

test("procedures that two people put on and take off: each one's ticks count", () => {
  // I took 2 off and put 9 on. They took 1 off and put 7 on.
  expect(withOwn("1,2,3", "1,3,9", "2,3,7")).toBe("3,7,9");
  expect(withOwn("1,2", "1,2", "1")).toBe("1");
});

test("several codes typed with commas: all, or none when one of them isn't there", () => {
  const { ProcedureCodes } = lists();
  expect(severalIn("ex002, EX001,", ProcedureCodes).map((one) => one.CodeNum)).toEqual([2, 1]);
  expect(severalIn("EX001, EX009", ProcedureCodes)).toEqual([]);
});
