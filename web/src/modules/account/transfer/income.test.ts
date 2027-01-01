// SPDX-License-Identifier: AGPL-3.0-or-later
// Income transfer: the balances by provider, when a transfer can be made, and what the page says it moves.
import { expect, test } from "vitest";
import { adjusted, windowOf, work } from "../payments/testing";
import { listsOf } from "../testing";
import { type Charges, chargeText, groupsOf, movesOf, transferBody, transferOff } from "./income";

const lists = listsOf({ prefs: { RigorousAccounting: "1" } });
const unearned = (Left: number, more = {}): Charges["Charges"][number] => ({
  ...adjusted(0, Left),
  Type: "PaySplit",
  SplitNum: 5,
  ProvNum: null,
  ...more,
});
const of = (Charges: Charges["Charges"], more: Partial<Charges> = {}): Charges => ({
  ...windowOf().AccountCharges,
  IsTransfer: true,
  Charges,
  CanTransfer: true,
  CanTransferFifo: true,
  ...more,
});

test("the groups add up, and one that comes to nothing isn't there", () => {
  const groups = groupsOf(
    of([
      work(11, 38.8),
      adjusted(12, 0, { ProcNum: 11 }),
      adjusted(13, -8.8),
      work(14, 20, { PatNum: 2 }),
      unearned(-20, { PatNum: 2, ProvNum: 91 }),
    ]),
    lists,
  );
  expect(groups.map(({ charges, credits, balance }) => [charges, credits, balance])).toEqual([[3880, -880, 3000]]);
  // The adjustment that counts at its procedure has no line, and each line says what is owed up to it.
  expect(groups[0]?.lines.map(({ text, amount, balance }) => [text, amount, balance])).toEqual([
    ["Proc: #19-MO Made-up filling", 3880, 3880],
    ["Adjustment", -880, 3000],
  ]);
});

test("money on nothing has the name of its type, or Unallocated", () => {
  expect(chargeText(unearned(-5), lists)).toBe("Unallocated");
  expect(chargeText(unearned(-5, { UnearnedType: 999_999 }), lists)).toBe("Unearned");
});

test("a transfer waits for something to move; with a problem it can be pressed, and the API says what it is", () => {
  expect(transferOff(of([]), lists, "Rigorous")).toBeUndefined();
  expect(transferOff(of([], { CanTransfer: false }), lists, "Rigorous")).toBe("There is nothing to transfer.");
  expect(transferOff(of([], { CanTransferFifo: false }), lists, "Rigorous")).toBeUndefined();
  const Problems = [{ Code: "x", Detail: "A payment plan doesn't add up.", References: [] }];
  expect(transferOff(of([], { CanTransfer: false, Problems }), lists, "Rigorous")).toBeUndefined();
  const strict = listsOf({ prefs: { RigorousAccounting: "0" } });
  expect(transferOff(of([]), lists, "Fifo")).toBeUndefined();
  expect(transferOff(of([]), strict, "Rigorous")).toBeUndefined();
  expect(transferOff(of([]), strict, "Fifo")).toContain("enforces rigorous accounting");
});

test("what goes away and what comes are the same sum", () => {
  const Splits = [
    { PatNum: 1, SplitAmt: -25, ProvNum: null },
    { PatNum: 1, SplitAmt: 25, ProvNum: 91, ProcNum: 11 },
  ];
  const { from, to, sum } = movesOf({ Splits }, of([work(11, 38.8), unearned(-25)]), lists);
  expect(sum).toBe(2500);
  expect(from.map(({ amount, where }) => [amount, where.endsWith(": Unallocated")])).toEqual([[-2500, true]]);
  expect(to.map(({ amount, where }) => [amount, where.endsWith(": Proc: #19-MO Made-up filling")])).toEqual([
    [2500, true],
  ]);
});

test("what a prepayment has for a moment only isn't shown, and doesn't count twice", () => {
  const Splits = [
    { PatNum: 1, SplitAmt: -10, ProvNum: 92, AdjNum: 13, ClinicNum: 4 },
    { PatNum: 1, SplitAmt: 10, ProvNum: 92, UnearnedType: 288, ClinicNum: 4 },
    { PatNum: 1, SplitAmt: 10, ProvNum: 91, AdjNum: 12, ClinicNum: 4 },
    { PatNum: 1, SplitAmt: -10, ProvNum: 92, UnearnedType: 288, ClinicNum: 4 },
  ];
  const charges = of([adjusted(12, 10), adjusted(13, -10)]);
  const { from, to, sum } = movesOf({ Splits }, charges, lists);
  expect([sum, from.length, to.length]).toEqual([1000, 1, 1]);
  expect([from[0]?.where, to[0]?.where].every((where) => where?.endsWith(": Adjustment"))).toBe(true);
  // Were it all that there is, it shows.
  expect(movesOf({ Splits: Splits.filter(({ UnearnedType }) => UnearnedType) }, charges, lists).to).toHaveLength(1);
  const withClinics = listsOf({ prefs: { EasyNoClinics: "0" }, Clinics: [{ ClinicNum: 4, Abbr: "North" }] as never });
  expect(movesOf({ Splits }, charges, withClinics).to[0]?.where).toContain(", North, ");
});

test("a transfer names what was shown, and its clinic, also when that is none", () => {
  const body = { PatNum: 1, DateAsOf: "2026-12-31", Logic: "Fifo", Basis: "b1" };
  expect(transferBody(1, "2026-12-31", "Fifo", "b1", 0)).toEqual({ ...body, ClinicNum: 0 });
  expect(transferBody(1, "2026-12-31", "Fifo", "b1", 4)).toEqual({ ...body, ClinicNum: 4 });
});
