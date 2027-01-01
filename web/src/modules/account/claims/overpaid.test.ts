// SPDX-License-Identifier: AGPL-3.0-or-later
// What insurance paid too much or too little: the rows, and that only what is different is sent.
import { expect, test } from "vitest";
import { pendingFault, pendingOf, stepsOf } from "./overpaid";
import { dataOf, row } from "./testing";

const data = dataOf({
  ClaimProcs: [
    row(1, 11, { Status: "Received", InsPayAmt: 50 }),
    row(2, 12, { Status: "Received", InsPayAmt: 76 }),
    row(3, 11, { Status: "Supplemental", InsPayAmt: 10 }),
    row(4, 12, { IsOverpay: true, InsEstTotalOverride: -20 }),
    row(5, 0, { Status: "Received", InsPayAmt: 5 }),
  ],
});
const rows = pendingOf(data);

test("one row for each procedure, with all that was paid on it and what waits", () => {
  expect(rows.map(({ of, insPay, over, under }) => [of.ClaimProcNum, insPay, over, under])).toEqual([
    [1, 6000, 0, 0],
    [2, 7600, 2000, 0],
  ]);
});
test("only changes are sent, and what goes is first", () => {
  const [one, two] = rows;
  if (!one || !two) throw new Error("rows");
  expect(stepsOf(rows)).toEqual([]);
  expect(
    stepsOf([
      { ...one, under: 1250 },
      { ...two, over: 0 },
    ]),
  ).toEqual([
    { is: "delete", ClaimProcNum: 4 },
    { is: "set", ClaimProcNum: 1, InsUnderpay: 12.5 },
  ]);
  // What waits already changes its own row, also from one side to the other.
  expect(stepsOf([{ ...two, over: 0, under: 300 }])).toEqual([{ is: "set", ClaimProcNum: 4, InsUnderpay: 3 }]);
});
test("not both, and nothing negative", () => {
  const [one] = rows;
  if (!one) throw new Error("rows");
  expect(pendingFault(rows)).toBeUndefined();
  expect(pendingFault([{ ...one, over: 1, under: 1 }])).toContain("both overpaid and underpaid");
  expect(pendingFault([{ ...one, over: -1 }])).toContain("cannot be negative");
});
