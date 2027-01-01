// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { alreadyOf, alreadyText } from "./already";

const row = (InsPayAmt: number, more: object = {}) => ({ Status: "Received" as const, InsPayAmt, ...more });

test("what was typed from the payer's paper stands before the same money of its ERA", () => {
  const already = alreadyOf([row(100), row(100), row(0, { Status: "NotReceived" })]);
  expect(alreadyText(already, 33200, 33200)).toBe(
    "200.00 was entered on this claim already, not from an ERA. With this payment it has 532.00; the payer's message says 332.00.",
  );
});

test("only what has no link to an ERA is said not to be from one, and a transfer isn't typed money", () => {
  const supplemental = { Status: "Supplemental" as const, Etrans835AttachNum: 7 };
  const moved = [row(5, { IsTransfer: true }), row(-5, { IsTransfer: true })];
  const both = alreadyOf([row(30), row(50, supplemental), ...moved]);
  expect(both).toEqual({ all: 8000, typed: 3000 });
  expect(alreadyText(both, 2000, 2000)).toMatch(
    /^80\.00 was entered on this claim already, 30\.00 of it not from an ERA\. /,
  );
  expect(alreadyText(alreadyOf([row(80, supplemental)]), 2000, 2000)).toBe(
    "80.00 was entered on this claim already. With this payment it has 100.00; the payer's message says 20.00.",
  );
  // Who may not look at claims has the sum alone.
  expect(alreadyText({ all: 8000, typed: null }, 2000, 2000)).toMatch(/^80\.00 was entered on this claim already\. /);
});

test("nothing is said of a claim without a payment, and no amount that can't be read", () => {
  expect(alreadyText(alreadyOf([row(0), row(0, { Status: "NotReceived" })]), 100, 100)).toBeNull();
  expect(alreadyText(null, 100, 100)).toBeNull();
  expect(alreadyText({ all: 100, typed: 100 }, null, null)).toBe(
    "1.00 was entered on this claim already, not from an ERA.",
  );
  expect(alreadyText({ all: 100, typed: 100 }, null, 300)).toBe(
    "1.00 was entered on this claim already, not from an ERA. The payer's message says 3.00.",
  );
});
