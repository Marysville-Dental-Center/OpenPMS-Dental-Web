// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { accountBlocked, ackText, allItems, firstQuestion, kindText, undoBlocked, weekOf } from "./history";
import { sent } from "./invented";

test("it opens with the last seven days and the kinds of the country", () => {
  const question = firstQuestion("2027-01-04", false);
  expect([question.DateFrom, question.DateTo]).toEqual(["2026-12-28", "2027-01-04"]);
  expect(question.Types).toContain("ERA_835");
  expect(firstQuestion("2027-01-04", true).Types).toContain("Claim_CA");
});

test("kinds and answers in the words of the list", () => {
  expect(["Claim_CA", "ERA_835"].map(kindText)).toEqual(["Claim", "ERA_835"]);
  expect(["A", "R", "Recd", "", "X"].map(ackText)).toEqual(["Accepted", "Rejected", "Received", "", ""]);
});

test("an older part stands before the newer one", () => {
  const parts = [
    { Items: [sent(3), sent(4)], ItemsNext: "x" },
    { Items: [sent(1), sent(2)], ItemsNext: null },
  ];
  expect(allItems(parts).map(({ EtransNum }) => EtransNum)).toEqual([1, 2, 3, 4]);
});

test("claims are undone together, anything else one at a time", () => {
  const report = sent(9, { Etype: "TextReport", PatNum: null });
  expect(undoBlocked([])).toBe("Please select at least one item first.");
  expect(undoBlocked([sent(1), sent(2, { Etype: "ClaimPrinted" })])).toBeUndefined();
  expect(undoBlocked([report])).toBeUndefined();
  expect(undoBlocked([sent(1), report])).toContain("one at a time");
  expect(accountBlocked([report])).toBe("Please select an item with a patient.");
  expect(accountBlocked([sent(1)])).toBeUndefined();
});

test("the week counts what went electronically, and what has no answer yet", () => {
  const items = [
    sent(1, { AckCode: "A" }),
    sent(2, { AckCode: "R" }),
    sent(3),
    sent(4, { Etype: "ClaimPrinted" }),
    sent(5, { Etype: "TextReport" }),
  ];
  expect(weekOf(items)).toEqual({ sent: 3, accepted: 1, waiting: 1, rejected: 1 });
});
