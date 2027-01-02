// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { alreadyOf, alreadyText, hasUnattached, isReceivedOtherwise } from "./already";

const row = (InsPayAmt: number, more: object = {}) => ({ Status: "Received" as const, InsPayAmt, ...more });

test("what was typed from the payer's paper stands before the same money of its ERA", () => {
  const already = alreadyOf([row(100), row(100), row(0, { Status: "NotReceived" })]);
  expect(alreadyText(already, 33200, 33200)).toBe(
    "200.00 stands on this claim already, and Open PMS doesn't know from which ERA. With this payment it has 532.00; the payer's message says 332.00.",
  );
});

test("only what has no link to an ERA is said not to be from one, and a transfer isn't typed money", () => {
  const supplemental = { Status: "Supplemental" as const, Etrans835AttachNum: 7 };
  const moved = [row(5, { IsTransfer: true }), row(-5, { IsTransfer: true })];
  const both = alreadyOf([row(30), row(50, supplemental), ...moved]);
  expect(both).toEqual({ all: 8000, typed: 3000 });
  expect(alreadyText(both, 2000, 2000)).toMatch(
    /^80\.00 stands on this claim already, 50\.00 of it from another ERA, and of 30\.00 Open PMS doesn't know from which ERA\. /,
  );
  expect(alreadyText(alreadyOf([row(80, supplemental)]), 2000, 2000)).toBe(
    "80.00 stands on this claim already, from another ERA. With this payment it has 100.00; the payer's message says 20.00.",
  );
  // Who may not look at claims has the sum alone.
  expect(alreadyText({ all: 8000, typed: null }, 2000, 2000)).toMatch(/^80\.00 stands on this claim already\. /);
});

test("nothing is said of a claim without a payment, and no amount that can't be read", () => {
  expect(alreadyText(alreadyOf([row(0), row(0, { Status: "NotReceived" })]), 100, 100)).toBeNull();
  expect(alreadyText(null, 100, 100)).toBeNull();
  expect(alreadyText({ all: 100, typed: 100 }, null, null)).toBe(
    "1.00 stands on this claim already, and Open PMS doesn't know from which ERA.",
  );
  expect(alreadyText({ all: 100, typed: 100 }, null, 300)).toBe(
    "1.00 stands on this claim already, and Open PMS doesn't know from which ERA. The payer's message says 3.00.",
  );
});

test("what was entered from this ERA already isn't said to be from another one", () => {
  const supplemental = { Status: "Supplemental" as const, Etrans835AttachNum: 7 };
  expect(alreadyText(alreadyOf([row(80, supplemental)]), 8000, 8000, true)).toBe(
    "80.00 stands on this claim already. With this payment it has 160.00; the payer's message says 80.00.",
  );
});

test("a new insurance payment is made of what is on none yet, also of a claim that was denied", () => {
  const onPayment = row(33.4, { ClaimPaymentNum: 7 });
  expect(hasUnattached([onPayment, row(0, { Status: "NotReceived" })])).toBe(false);
  expect(hasUnattached([onPayment, row(61.2, { ClaimPaymentNum: null })])).toBe(true);
  expect(hasUnattached([onPayment, row(0)])).toBe(true);
});

test("a claim was received without this ERA when a received row isn't linked to it, also with 0.00", () => {
  const waits = row(0, { Status: "NotReceived" });
  const linked = { Etrans835AttachNum: 7 };
  expect(isReceivedOtherwise([], false)).toBe(false);
  expect(isReceivedOtherwise([waits, row(0, { Status: "Preauth" })], false)).toBe(false);
  expect(isReceivedOtherwise([waits, row(36)], false)).toBe(true);
  expect(isReceivedOtherwise([waits, row(0)], false)).toBe(true);
  expect(isReceivedOtherwise([waits, row(5, { Status: "Supplemental" })], false)).toBe(true);
  expect(isReceivedOtherwise([waits, row(5, { Status: "CapClaim" })], false)).toBe(true);
  // With a link it is another ERA's, unless some of this one is entered.
  expect(isReceivedOtherwise([waits, row(36, linked)], false)).toBe(true);
  expect(isReceivedOtherwise([waits, row(36, linked)], true)).toBe(false);
  expect(isReceivedOtherwise([waits, row(36, linked), row(0)], true)).toBe(true);
});
