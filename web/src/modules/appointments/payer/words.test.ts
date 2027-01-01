// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import {
  type Check,
  colorOf,
  historyLine,
  historyMark,
  historyState,
  limitText,
  type Need,
  type Predetermination,
  plannedIn,
  preAuthOf,
  predeterminationNote,
} from "./words";

const need = (ProcNum: number, ProcCode: string, more: Partial<Need> = {}): Need => ({
  ProcNum,
  ProcCode,
  PlanNum: 1,
  CarrierNum: 1,
  Ordinal: 1,
  IsPracticeListOnly: false,
  ...more,
});
const states = (all: Record<number, Predetermination["State"]>) =>
  new Map(Object.entries(all).map(([number, State]) => [Number(number), { State }]));

test("as long as nobody knows what was decided, those of the carriers' lists need a preauthorization", () => {
  const needs = [need(2, "EX002", { Ordinal: 2 }), need(1, "EX001"), need(3, "EX003", { IsPracticeListOnly: true })];
  expect(preAuthOf(needs, undefined)).toEqual({ preAuth: "PreAuth", codes: "EX001, EX002" });
  // Then the practice's own count too, and what is decided doesn't.
  expect(preAuthOf(needs, states({ 1: "Declined" }))).toEqual({ preAuth: "PreAuth", codes: "EX003, EX002" });
  expect(preAuthOf(needs, states({ 1: "Sent", 2: "Waiting", 3: "Waiting" }))).toEqual({
    preAuth: "PreAuth on its way",
    codes: "EX003, EX002",
  });
  expect(preAuthOf(needs, states({ 1: "Sent", 2: "Answered", 3: "DeclinedOption" })).preAuth).toBe("");
  expect(preAuthOf([need(1, "EX001"), need(1, "EX001", { Ordinal: 2 })], undefined).codes).toBe("EX001");
  expect(preAuthOf([], undefined).preAuth).toBe("");
});

test("the color is that of the first carrier that has one", () => {
  const color = (number: number) => ({ 1: 0xff000000 | 0, 2: 0xff00ff00 | 0 })[number] ?? 0;
  expect(colorOf([need(1, "EX001", { Ordinal: 2, CarrierNum: 2 }), need(2, "EX002")], color)).toBe(0xff00ff00 | 0);
  expect(colorOf([need(1, "EX001", { CarrierNum: 2, IsPracticeListOnly: true })], color)).toBe(0);
});

const line = (more: Partial<Check["Lines"][number]> = {}): Check["Lines"][number] => ({
  ProcNum: 1,
  ProcCode: "EX001",
  Over: false,
  How: "Estimate",
  ...more,
});
const check = (more: Partial<Check> = {}): Check => ({
  AptNum: 1,
  PatNum: 1,
  AptDateTime: "2027-03-01T09:00:00-08:00",
  State: "Read",
  PatientOwes: 0,
  Lines: [],
  ...more,
});

test("money that is owed goes before what has to be looked at; what waits or was missed has no mark", () => {
  expect(historyMark(undefined)).toBe("");
  expect(historyMark(check({ PatientOwes: 20, Lines: [line({ How: "Check" })] }))).toBe("$");
  expect(historyMark(check({ State: "ReadEarlier", PatientOwes: 20 }))).toBe("$");
  expect(historyMark(check({ State: "Unread", PatientOwes: 20 }))).toBe("?");
  expect(historyMark(check({ Lines: [line({ How: "Check" })] }))).toBe("?");
  expect(historyMark(check({ State: "Waiting" }))).toBe("");
  expect(historyMark(check({ State: "Missed" }))).toBe("");
});

test("one line says why", () => {
  const limit = { Quantity: 2, Period: "Years", Periods: 1, Per: "Patient", Held: true } as const;
  const services = [{ Date: "2026-02-01" }, { Date: "2026-06-15" }] as never;
  const over = line({ Over: true, Limit: limit, Services: services });
  expect(historyLine(check({ PatientOwes: 508, Lines: [over, line({ ProcCode: "EX002", Over: true })] }))).toBe(
    "Payer history: patient owes $508.00 (EX001 over limit: 2 per year, last 06/15/2026, and 1 more)",
  );
  expect(historyLine(check({ PatientOwes: 5, Lines: [line({ Over: true, Reason: "Frequency limit" })] }))).toContain(
    "(EX001: Frequency limit)",
  );
  expect(historyLine(check({ PatientOwes: 5 }))).toBe("Payer history: patient owes $5.00");
  expect(historyLine(check({ State: "Unread" }))).toBe("Payer history: not read, check the payer's site");
  expect(historyLine(check({ Lines: [line({ How: "Check", CheckReason: "NoTooth" })] }))).toBe(
    "Payer history: check by hand (EX001: the payer names no tooth)",
  );
  expect(historyLine(check())).toBe("");
});

test("limits in words", () => {
  const limit = { Quantity: 1, Period: "Years", Periods: 5, Per: "Tooth", Held: true } as const;
  expect(limitText(limit)).toBe("1 per 5 years per tooth");
  expect(limitText({ ...limit, Period: "ServiceYear", Per: "Patient" })).toBe("1 per benefit year");
  expect(limitText({ ...limit, Period: "Other", Per: "Arch" })).toBe("1 per arch");
});

test("what Edit Appointment says of the history", () => {
  const at = () => "02/20/2027, 8:52 AM";
  expect(historyState(check({ DateTimeRead: "x", PatientOwes: 12 }), at)).toBe(
    "Payer history: read 02/20/2027, 8:52 AM; patient owes $12.00",
  );
  expect(historyState(check({ State: "Waiting" }), at)).toBe("Payer history: waiting for the payer");
  expect(historyState(undefined, at)).toBe("");
});

test("predeterminations: what lapses before the visit first, then when the answer is expected and what the payer said", () => {
  const state = (State: Predetermination["State"], more: Partial<Predetermination> = {}) =>
    ({
      State,
      DateSent: null,
      DateExpected: null,
      DateLapses: null,
      PlanPays: null,
      PatientPays: null,
      ...more,
    }) as Predetermination;
  const texts = (day: string | null, ...all: Predetermination[]) =>
    predeterminationNote(
      day,
      all.map((one, at) => ({ code: `EX00${at + 1}`, state: one })),
    ).map(({ text, isWarning }) => `${isWarning ? "! " : ""}${text}`);
  const sent = state("Sent", { DateSent: "2027-02-01", DateExpected: "2027-02-20" });
  const answered = state("Answered", { PlanPays: 820, PatientPays: 430.5, DateLapses: "2027-06-12" });
  expect(texts("2027-02-10", sent)).toEqual([
    "Predetermination expected about 02/20/2027: the patient's portion is an estimate until then.",
  ]);
  expect(texts(null, sent)).toEqual(["Predetermination sent 02/01/2027, expected about 02/20/2027."]);
  expect(texts(null, state("Sent"))).toEqual(["Predetermination sent, not answered yet."]);
  expect(texts("2027-07-01", answered, state("Lapsed"))).toEqual([
    "! Estimate for EX001 lapses 06/12/2027, before this visit: tick it again in Treatment Plan.",
    "! Estimate for EX002 has lapsed: tick it again in Treatment Plan.",
    "Predetermination answered for EX001: the plan pays $820, the patient $430.50.",
  ]);
  expect(texts("2027-02-10", state("Declined"), state("Waiting"))).toEqual([]);
});

test("the procedures of a planned appointment are those that are planned on it", () => {
  const codes = [{ CodeNum: 7, ProcCode: "EX007" }];
  const row = (ProcNum: number, more: object) => ({ ProcNum, CodeNum: 7, ProcStatus: "TP", ...more }) as never;
  const all = [row(1, { AptNum: 5 }), row(2, { PlannedAptNum: 5 }), row(3, { AptNum: 5, ProcStatus: "C" })];
  expect(plannedIn(all, { AptNum: 5, AptStatus: "Scheduled" }, codes)).toEqual([{ ProcNum: 1, code: "EX007" }]);
  expect(plannedIn(all, { AptNum: 5, AptStatus: "Planned" }, codes)).toEqual([{ ProcNum: 2, code: "EX007" }]);
});
