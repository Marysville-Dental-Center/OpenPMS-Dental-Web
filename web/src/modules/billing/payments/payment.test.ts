// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { attached, payment, split } from "./invented";
import * as one from "./payment";

const nums = (claims: readonly { ClaimNum: number }[]): number[] => claims.map(({ ClaimNum }) => ClaimNum);

test("it says how much is still to attach", () => {
  const balance = one.balanceOf(payment());
  expect(balance).toEqual({ amount: 54_000, attached: 30_400, left: 23_600 });
  expect(one.balanceText(balance)).toBe("still 236.00");
  expect(one.balanceText({ ...balance, left: -100 })).toBe("1.00 too much");
  expect(one.balanceText({ ...balance, left: 0 })).toBe("Equal");
});

test("a claim that was taken off is outstanding again, and an attached one isn't", () => {
  const listed = [split(1), split(3)];
  expect(nums(one.outstandingOf(listed, [attached(1, 1)], [split(4), split(3)]))).toEqual([3, 4]);
  expect(nums(one.outstandingOf(listed, [attached(4, 1)], [split(4), split(4)]))).toEqual([1, 3]);
});

test("the claims are looked for by name and by claim ID", () => {
  const claims = [split(1), split(2, { PatName: "Trial, Nora", ClaimIdentifier: "d2" })];
  expect(nums(one.shownOf(claims, { name: "TRIAL", claimId: "" }))).toEqual([2]);
  expect(nums(one.shownOf(claims, { name: "", claimId: "D" }))).toEqual([1]);
  expect(one.statusText(split(1, { ClaimStatus: "H" }))).toBe("Unknown");
  expect(one.needsPayment(split(1, { ClaimStatus: "S" }))).toBe(true);
});

test("a claim without a received amount is not attached, and that is said", () => {
  expect(one.notAttached([1, 2], payment())).toBe("");
  expect(one.notAttached([9], payment())).toMatch(/^There are no valid/);
  expect(one.notAttached([1, 9], payment())).toMatch(/^There was at least one/);
});

test("the order is the EOB's: one place at a time, or dropped where it belongs", () => {
  const claims = [attached(1, 1), attached(2, 2), attached(3, 3), attached(4, 4)];
  expect(nums(one.stepped(claims, new Set([2, 3]), -1))).toEqual([2, 3, 1, 4]);
  expect(nums(one.stepped(claims, new Set([2, 3]), 1))).toEqual([1, 4, 2, 3]);
  expect(nums(one.stepped(claims, new Set([1]), -1))).toEqual([1, 2, 3, 4]);
  expect(nums(one.dropped(claims, 4, 2))).toEqual([1, 4, 2, 3]);
  expect(nums(one.dropped(claims, 1, null))).toEqual([2, 3, 4, 1]);
  expect(one.changedOrder(one.stepped(claims, new Set([1]), 1))).toEqual([
    { ClaimNum: 2, PaymentRow: 1 },
    { ClaimNum: 1, PaymentRow: 2 },
  ]);
  expect(one.changedOrder(claims)).toEqual([]);
});

test("it is finished only when the amounts are equal, with a claim and a day that has come", () => {
  const settings = { today: "2026-12-31", isFutureAllowed: false };
  expect(one.finishOff(payment(), settings)).toBe("Amounts do not match: still 236.00.");
  expect(one.finishOff(payment({ TotalAttached: 540 }), settings)).toBeNull();
  expect(one.finishOff(payment({ TotalAttached: 0, Claims: [] }, { CheckAmt: 0 }), settings)).toMatch(
    /At least one claim/,
  );
  const future = payment({ TotalAttached: 540 }, { CheckDate: "2027-01-01" });
  expect(one.finishOff(future, settings)).toMatch(/future/);
  expect(one.finishOff(future, { ...settings, isFutureAllowed: true })).toBeNull();
  const other = [{ PatNum: 912, PatName: "Demo, Ines", ProcDate: "2026-12-15" }];
  expect(one.secondaryOf(payment({ SecondaryClaims: other }))).toEqual([
    { patNum: 912, text: "Demo, Ines, 12/15/2026" },
  ]);
});
