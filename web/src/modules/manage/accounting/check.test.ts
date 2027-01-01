// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { checkEntry, checkFault } from "./check";

const paid = { account: 1, debit: null, credit: 9550, check: "2073", payee: "Placeholder Lab" };
const fees = { ...paid, account: 7, debit: 9550, credit: null };

test("the check is the one entry of the account, or the only one that takes money out", () => {
  expect(checkEntry([fees, paid], 1)).toBe(paid);
  const back = { ...paid, debit: 100, credit: null };
  expect(checkEntry([back, paid, fees], 1)).toBe(paid);
  expect(checkEntry([paid, { ...paid }, fees], 1)).toBeUndefined();
  expect(checkEntry([fees], 1)).toBeUndefined();
});

test("each reason why there is no check", () => {
  expect(checkFault([fees, paid], 1)).toBeNull();
  expect(checkFault([fees], 1)).toMatch(/exactly one credit/);
  expect(checkFault([fees, { ...paid, debit: 9550, credit: null }], 1)).toMatch(/more than zero/);
  expect(checkFault([fees, { ...paid, payee: " " }], 1)).toMatch(/Payee/);
  expect(checkFault([fees, { ...paid, check: "" }], 1)).toMatch(/Check Number/);
});
