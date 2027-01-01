// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { type Call, callerOf, type Match, shownCalls } from "./caller";

const match = (more: Partial<Match> = {}): Match => ({
  Phone: "+15035550100",
  IsPracticeLine: false,
  IsTextable: true,
  Contact: null,
  Patients: [],
  Businesses: [],
  ...more,
});

test("whose number it is: patients, businesses, a contact, or nobody's yet", () => {
  const family = callerOf(
    match({
      Patients: [
        { PatNum: 1, Name: "Demo, Ines", PhoneField: "HmPhone", HasUpcomingAppointment: true },
        { PatNum: 2, Name: "Demo, Jo", PhoneField: "WirelessPhone" },
      ],
      Businesses: [{ Kind: "Carrier", Key: 3, Name: "Sample Insurance" }],
    }),
  );
  expect(family.patients.map(({ about }) => about)).toEqual([
    "Patient, home phone; has an appointment booked",
    "Patient, mobile phone",
  ]);
  expect(family.businesses).toEqual(["Insurance carrier: Sample Insurance"]);
  expect([family.isNew, family.say]).toEqual([false, null]);
  expect(callerOf(match()).isNew).toBe(true);
  expect(callerOf(match({ IsPracticeLine: true }))).toMatchObject({
    isNew: false,
    say: /* own */ expect.stringMatching(/own lines/),
  });
  expect(callerOf(match({ Phone: null })).say).toMatch(/Not a number/);
});

test("the calls that show, and the one whose number is being typed stays when it is over", () => {
  const call = (CallNum: number, more: Partial<Call> = {}): Call => ({
    CallNum,
    State: "Ringing",
    DateTimeStart: `2027-01-12T09:0${CallNum}:00-08:00`,
    ...more,
  });
  const show = (calls: readonly Call[], hidden: ReadonlySet<number>, kept: Call | null, since?: string) =>
    shownCalls(calls, hidden, kept, since).map(({ CallNum, isOver }) => [CallNum, isOver]);
  expect(show([call(1), call(2)], new Set(), null)).toEqual([
    [2, false],
    [1, false],
  ]);
  expect(show([call(1), call(2)], new Set([2]), null)).toEqual([[1, false]]);
  expect(show([call(2)], new Set(), call(1))).toEqual([
    [2, false],
    [1, true],
  ]);
  expect(show([], new Set([1]), call(1))).toEqual([]);
  // Whoever opens the page in the middle of a colleague's call isn't told of it; one that has just been answered may be their own.
  const answered = [call(1, { State: "Answered" }), call(5, { State: "Answered" })];
  expect(show(answered, new Set(), null, "2027-01-12T09:05:30-08:00")).toEqual([[5, false]]);
});
