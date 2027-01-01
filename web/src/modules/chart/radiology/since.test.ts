// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { linesOf, type Order, since } from "./since";

const order = (ProcNum: number, more: Partial<Order> = {}) =>
  ({ ProcNum, PatNum: 912, CodeNum: 1, AptDateTime: "2027-01-12T09:00:00-08:00", ETag: "a", ...more }) as Order;
const seen = (orders: readonly Order[], ProvNum = 7) => ({ ProvNum, orders });

test("the same orders in another order, another version or the same moment written in another way are no change", () => {
  const again = [order(2), order(1, { ETag: "b", AptDateTime: "2027-01-12T17:00:00Z" })];
  expect(since(seen([order(1), order(2)]), seen(again))).toBeNull();
});

test("another patient, code, time or provider is one", () => {
  const before = seen([order(1)]);
  for (const more of [{ PatNum: 913 }, { CodeNum: 2 }, { AptDateTime: "2027-01-12T10:00:00-08:00" }])
    expect(since(before, seen([order(1, more)]))?.changed).toHaveLength(1);
  expect(since(before, seen([order(1)], 8))?.isOtherProvider).toBe(true);
});

test("of many some are named and the rest counted", () => {
  const many = Array.from({ length: 8 }, (_, at) => order(at + 1));
  const found = since(seen([]), seen(many));
  expect(found && linesOf(found, ({ ProcNum }) => `#${ProcNum}`)).toEqual(["New: #1; #2; #3; #4; #5; 3 more."]);
});
