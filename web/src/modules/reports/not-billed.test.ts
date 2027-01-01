// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { claimBody, groupsOf, type How, type Proc } from "./not-billed";

const proc = (ProcNum: number, more: Partial<Proc> = {}): Proc => ({
  ProcNum,
  PatNum: 912,
  patient: "Mockup, Ada",
  day: "2027-01-12",
  clinic: 0,
  place: "Office",
  diagnoses: [],
  coverages: ["Primary"],
  made: [],
  ...more,
});
const how: How = { isAuto: true, byClinic: false, byPlace: false, most: 0 };
const numbers = (procs: readonly Proc[], more: Partial<How> = {}) =>
  groupsOf(procs, { ...how, ...more }).map((group) => [group.procs.map(({ ProcNum }) => ProcNum), group.count]);

test("by patient, and only what has the same claims goes together", () => {
  const two = ["Primary", "Secondary"];
  const all = [
    proc(1, { coverages: two }),
    proc(2, { PatNum: 913 }),
    proc(3, { coverages: two, made: ["Primary"] }),
    proc(4, { coverages: two }),
  ];
  expect(numbers(all)).toEqual([
    [[1, 4], 2],
    [[3], 1],
    [[2], 1],
  ]);
  // Not grouped, what stands first says which claims there are.
  expect(numbers(all, { isAuto: false })).toEqual([
    [[1, 3, 4], 2],
    [[2], 1],
  ]);
});

test("one clinic, or else one place, on a claim", () => {
  const all = [
    proc(1, { clinic: 1 }),
    proc(2, { clinic: 2, place: "School" }),
    proc(3, { clinic: 1, place: "School" }),
  ];
  expect(numbers(all, { byClinic: true })).toEqual([
    [[1, 3], 1],
    [[2], 1],
  ]);
  expect(numbers(all, { byPlace: true })).toEqual([
    [[1], 1],
    [[2, 3], 1],
  ]);
  // Not grouped it is asked for all the same, and the server says why not.
  expect(numbers(all, { byClinic: true, isAuto: false })).toEqual([[[1, 2, 3], 0]]);
});

test("four diagnoses on a dental claim, twelve on a medical one, seven procedures in Canada", () => {
  const some = (coverages: string[]) =>
    Array.from({ length: 8 }, (_, at) => proc(at + 1, { diagnoses: [`D${at}`], coverages }));
  expect(numbers(some(["Primary"]))).toEqual([
    [[1, 2, 3, 4], 1],
    [[5, 6, 7, 8], 1],
  ]);
  expect(numbers(some(["Medical"]))).toEqual([[[1, 2, 3, 4, 5, 6, 7, 8], 1]]);
  expect(numbers(some(["Medical"]), { most: 7 }).map(([own]) => own)).toEqual([[1, 2, 3, 4, 5, 6, 7], [8]]);
});

test("claims that exist are named, so that they aren't made again", () => {
  const [group] = groupsOf([proc(1, { coverages: ["Primary", "Secondary"], made: ["Primary"] })], how);
  if (!group) throw new Error("no group");
  expect(claimBody(group, { zero_fee_procedures: "Yes" })).toEqual({
    PatNum: 912,
    ProcNums: [1],
    ClaimType: "P",
    Source: "ProcNotBilled",
    HasPriClaim: true,
    HasSecClaim: false,
    HasTertiaryClaim: false,
    Answers: { zero_fee_procedures: "Yes" },
  });
});
