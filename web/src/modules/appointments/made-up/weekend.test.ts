// SPDX-License-Identifier: AGPL-3.0-or-later
// The made-up practice is closed on weekends, and the tests run on every day.
import { afterAll, beforeAll, expect, test, vi } from "vitest";
import * as book from "./day.mjs";

const { ofPatient } = book as unknown as {
  ofPatient: (PatNum: number, patients: object[]) => { Items: object[]; Undated: object[] };
};

beforeAll(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  // A Saturday.
  vi.setSystemTime(new Date("2027-01-02T12:00:00-08:00"));
});
afterAll(() => void vi.useRealTimers());

test("on a day without visits a patient's own are whole all the same", () => {
  const patients = Array.from({ length: 300 }, (_, at) => ({
    PatNum: 901 + at,
    LName: "Dummy",
    FName: "Ines",
    Guarantor: 901 + at,
  }));
  const { Items, Undated } = ofPatient(912, patients);
  expect(Items.length + Undated.length).toBeGreaterThanOrEqual(7);
  for (const one of [...Items, ...Undated]) expect(one).toMatchObject({ Pattern: expect.stringMatching(/^[X/]+$/) });
});
