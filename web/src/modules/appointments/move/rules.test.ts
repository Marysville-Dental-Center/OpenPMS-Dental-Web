// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import type { Appointment, Block, BookLists, Operatory } from "../book/answers";
import {
  assignedTo,
  atTime,
  broughtBy,
  isWhereItWas,
  lengthWithin,
  patternFor,
  patternOfLength,
  startWithin,
  type TimeLists,
} from "./rules";

const Providers = [
  { ProvNum: 1, IsSecondary: false },
  { ProvNum: 2, IsSecondary: false },
  { ProvNum: 3, IsSecondary: true },
  { ProvNum: 4, IsSecondary: true },
] as unknown as BookLists["Providers"];
const prefs = (more: Record<string, string> = {}) =>
  Object.entries(more).map(([PrefName, ValueString]) => ({ PrefName, ValueString })) as unknown as BookLists["Prefs"];
const operatory = { OperatoryNum: 7, ProvDentist: 1, ProvHygienist: 3 } as Operatory;
const hours = (ProvNum: number, from: string, to: string, OperatoryNums = [7]) =>
  ({ SchedType: "Provider", ProvNum, StartTime: from, StopTime: to, OperatoryNums }) as unknown as Block;

test("who is scheduled in the operatory counts before whom it belongs to, until the minute their time ends", () => {
  const blocks = [
    hours(2, "09:00:00", "10:00:00"),
    hours(4, "09:00:00", "12:00:00"),
    hours(1, "08:00:00", "17:00:00", []),
  ];
  const at = (minutes: number, second = false) => assignedTo(operatory, blocks, Providers, minutes, second);
  expect([at(539), at(540), at(599), at(600)]).toEqual([1, 2, 2, 1]);
  expect([at(539, true), at(540, true)]).toEqual([3, 4]);
  expect(assignedTo({ ...operatory, ProvHygienist: null }, [], Providers, 540, true)).toBeNull();
});

const times = (codes: readonly (readonly [time: string, isHygiene?: boolean])[], notes: readonly object[] = []) =>
  ({
    ProcedureCodes: codes.map(([ProcTime, IsHygiene = false], index) => ({ CodeNum: index + 1, ProcTime, IsHygiene })),
    ProcCodeNotes: notes,
  }) as unknown as TimeLists;
const both = { ProvNum: 1, ProvHyg: 3 };

test("the provider's time adds up, the time around it is the longest of one", () => {
  const of = (...codes: string[]) =>
    patternFor(
      codes.map((_, index) => index + 1),
      both,
      times(codes.map((one) => [one] as const)),
      prefs(),
      5,
    );
  expect(of("/X/", "/X/", "/XX/", "/XX/")).toBe("/XXXXXX/");
  expect(of("//XXX/", "/X/")).toBe("//XXXX/");
  expect(of("X", "XX")).toBe("XXX");
  expect(of("/XXX///XX///")).toBe("/XXX///XX///");
  expect(of("///", "X")).toBe("///X");
  expect(of("")).toBe("/");
  expect(of("X".repeat(30), "X".repeat(30))).toHaveLength(39);
});

test("the length goes by the step of the practice, and by what a provider needs for a code", () => {
  const lists = times(
    [["X"], ["X", true]],
    [
      { CodeNum: 1, ProvNum: 2, ProcTime: "XXX" },
      { CodeNum: 2, ProvNum: 3, ProcTime: "/X/" },
    ],
  );
  expect(patternFor([1], both, lists, prefs(), 10)).toBe("XX");
  expect(patternFor([1], both, lists, prefs(), 15)).toBe("XXX");
  expect(patternFor([1], { ProvNum: 2, ProvHyg: 3 }, lists, prefs(), 5)).toBe("XXX");
  expect(patternFor([2], { ProvNum: 2, ProvHyg: 3 }, lists, prefs(), 5)).toBe("/X/");
  expect(patternFor([], both, lists, prefs(), 10)).toBe("//////");
  expect(patternFor([], both, lists, prefs({ AppointmentWithoutProcsDefaultLength: "15" }), 10)).toBe("///");
});

test("longer is filled up, shorter is cut, one step at least and 390 minutes at most", () => {
  expect(patternOfLength("/XX/", 30, 10)).toBe("/XX///");
  expect(patternOfLength("/XX/", 10, 10)).toBe("/X");
  expect(patternOfLength("/XX/", 0, 15)).toBe("/XX");
  expect(patternOfLength("X", 1000, 10)).toHaveLength(78);
  expect([lengthWithin(0, 480, 10), lengthWithin(500, 480, 10), lengthWithin(300, 1380, 10)]).toEqual([10, 390, 50]);
});

test("a start is on a step, and the end on the same day", () => {
  expect([startWithin(484, 30, 10), startWithin(485, 30, 10), startWithin(-50, 30, 10)]).toEqual([480, 490, 0]);
  expect([startWithin(2000, 30, 10), startWithin(2000, 25, 15)]).toEqual([1400, 1410]);
  expect(atTime("2027-01-12T09:20:00-08:00", 605)).toBe("2027-01-12T10:05:00-08:00");
});

const appointment = (more: Partial<Appointment> = {}) =>
  ({
    AptNum: 1,
    AptStatus: "Scheduled",
    AptDateTime: "2027-01-12T09:00:00-08:00",
    DateTimeAskedToArrive: null,
    Op: 1,
    ProvNum: 1,
    ProvHyg: 3,
    Pattern: "XXXX",
    Confirmed: 5,
    ...more,
  }) as Appointment;
const brought = (
  more: Partial<Appointment>,
  start = 600,
  early = 0,
  given: Record<string, string> = {},
  blocks: Block[] = [],
) =>
  broughtBy(appointment(more), { AskToArriveEarly: early }, { operatory, start }, blocks, {
    Providers,
    Prefs: prefs(given),
  });

test("the time to arrive: the patient's own minutes are said, an old one is asked, none stays none", () => {
  expect(brought({}).arrival).toBeUndefined();
  expect(brought({}, 600, 10).arrival).toEqual({ minutes: 10, time: 590, isAsked: false });
  const asked = { DateTimeAskedToArrive: "2027-01-12T08:45:00-08:00" };
  expect(brought(asked).arrival).toEqual({ minutes: 15, time: 585, isAsked: true });
  expect(brought(asked, 540).arrival).toBeUndefined();
  // Later than the appointment was: that made no sense, and goes.
  expect(brought({ DateTimeAskedToArrive: "2027-01-12T09:10:00-08:00" }).arrival).toMatchObject({ time: null });
  expect(brought({ ...asked, AptStatus: "PtNote" })).toEqual({});
});

test("the provider of the place, as the practice wants it asked", () => {
  expect(brought({}).providers).toBeUndefined();
  expect(brought({ ProvNum: 2 }).providers).toEqual({ ProvNum: 1, isAsked: true, isUsual: true });
  const how = (value: string) => brought({ ProvNum: 2 }, 600, 0, { ApptModuleProviderPrompt: value }).providers;
  expect(how("1")).toMatchObject({ isAsked: true, isUsual: false });
  expect(how("2")).toMatchObject({ isAsked: false, isUsual: true });
  expect(how("3")).toBeUndefined();
});

test("a place without a hygienist takes them away only where the practice wants it", () => {
  const alone = { ...operatory, ProvHygienist: null };
  const of = (given: Record<string, string>) =>
    broughtBy(appointment({ ProvNum: 2 }), undefined, { operatory: alone, start: 600 }, [], {
      Providers,
      Prefs: prefs(given),
    }).providers;
  expect(of({})).toEqual({ ProvNum: 1, isAsked: true, isUsual: true });
  expect(of({ ApptSecondaryProviderConsiderOpOnly: "1" })).toMatchObject({ ProvNum: 1, ProvHyg: null });
});

test("it is where it was as long as nobody changed what the move goes by", () => {
  expect(isWhereItWas(appointment({ Note: "another" }), appointment())).toBe(true);
  expect(isWhereItWas(appointment({ Confirmed: 6 }), appointment())).toBe(false);
  expect(isWhereItWas(undefined, appointment())).toBe(false);
});
